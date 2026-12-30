import { Suspense } from "react";
import type { Metadata } from "next";
import { OverviewView } from "@/components/admin/overview-view";
import { PhotoPageLoading } from "@/components/admin/page-loading";
import { attentionOf } from "@/lib/attention";
import { requireSuperadmin } from "@/lib/auth/dal";
import { formatLongDate, formatRelative, formatWeekday, formatWeekdayNumber, localDay } from "@/lib/format";
import { getOpenAlerts } from "@/lib/kpi/open-alerts";
import { getFleetDevices, getHubOverview } from "@/lib/kpi/queries";
import { getTenantsList } from "@/lib/kpi/tenant360";
import { payingTenants, planShares, renewalsOf } from "@/lib/overview";

export const metadata: Metadata = {
  title: "Centre de contrôle",
  description: "Ce qui demande une action aujourd'hui, et l'état des entreprises et de leurs postes.",
};

export const instant = false;

async function OverviewContent() {
  const [session, overview, devices, tenants, openAlerts] = await Promise.all([
    requireSuperadmin(), getHubOverview(), getFleetDevices(), getTenantsList(), getOpenAlerts(),
  ]);
  // Audit 24/12 (H1) : tendances réelles des sept derniers jours, sans coefficient ni valeur par défaut. Les textes de
  // date sont écrits ici : le navigateur n'a pas tout à fait la même heure et en écrirait parfois un autre.
  const now = Date.now();
  const today = localDay(now);

  return (
    <OverviewView
      firstName={(session.profile.fullName ?? "").trim().split(/\s+/)[0] ?? ""}
      attention={attentionOf(tenants, openAlerts)}
      overview={overview}
      devices={devices.map((d) => ({
        // Un même ordinateur peut servir deux entreprises : l'identifiant seul n'est pas unique.
        key: `${d.tenantId}:${d.deviceId}`,
        name: d.deviceName || `Poste ${d.deviceId.slice(0, 8)}`,
        tenantId: d.tenantId,
        tenantName: d.tenantName,
        status: d.lastStatus,
        seen: formatRelative(d.lastSeenAt, now),
      }))}
      renewals={renewalsOf(tenants)}
      plans={planShares(tenants)}
      clients={payingTenants(tenants)}
      moneyDays={overview.trend.map((day) => ({
        label: day.date === today ? "Auj." : formatWeekdayNumber(day.date),
        title: formatLongDate(day.date),
        invoiced: day.revenueXaf,
        paid: day.paidXaf,
      }))}
      syncDays={overview.trend.map((day) => ({
        label: day.date === today ? "Auj." : formatWeekday(day.date),
        title: formatLongDate(day.date),
        runs: day.syncRuns,
        errors: day.syncErrors,
        today: day.date === today,
      }))}
    />
  );
}

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<PhotoPageLoading />}>
      <OverviewContent />
    </Suspense>
  );
}
