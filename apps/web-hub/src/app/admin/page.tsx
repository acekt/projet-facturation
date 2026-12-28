import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Building2, FileText, Laptop, LayoutDashboard, Repeat, ShieldCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { EmptyRow, RefreshButton } from "@/components/admin/list-controls";
import { RevenueTrendChart, SyncHealthChart } from "@/components/admin/overview-charts";
import { HubPageHeader } from "@/components/admin/page-header";
import { TABLE } from "@/components/admin/table-classes";
import { ToneBadge } from "@/components/admin/tone-badge";
import { formatDateTime, formatFcfa, formatLongDate, formatNumber, formatPercent, formatRelative, formatShortDay, localDay, plural } from "@/lib/format";
import { getFleetDevices, getHubOverview } from "@/lib/kpi/queries";
import { DEVICE_STATUS } from "@/lib/labels";

export const metadata: Metadata = {
  title: "Centre de contrôle",
  description: "Vue d'ensemble des entreprises clientes, des postes et des alertes.",
};

export const instant = false;

async function OverviewContent() {
  const [overview, fleetDevices] = await Promise.all([getHubOverview(), getFleetDevices()]);
  const { tenants, fleet, alerts, todayMetrics } = overview;

  // Audit 24/12 (H1) : tendances réelles des 7 derniers jours, sans coefficient ni valeur par défaut.
  const today = localDay();
  const days = overview.trend.map((t) => ({
    ...t,
    label: t.date === today ? "Aujourd'hui" : formatShortDay(t.date),
    title: formatLongDate(t.date),
  }));
  const syncSuccessRate = todayMetrics.syncRuns > 0 ? Math.round(((todayMetrics.syncRuns - todayMetrics.syncErrors) / todayMetrics.syncRuns) * 100) : null;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <KpiCard
          title="Entreprises"
          value={formatNumber(tenants.total)}
          variant="indigo"
          icon={<Building2 className="h-4 w-4" aria-hidden="true" />}
          delta={{
            value: `${plural(overview.tenantsCreatedThisMonth, "créée")} ce mois-ci`,
            isPositive: overview.tenantsCreatedThisMonth > 0,
            isNeutral: overview.tenantsCreatedThisMonth === 0,
          }}
          description={[
            plural(tenants.active, "active"),
            `${tenants.trial} à l'essai`,
            tenants.grace > 0 && `${tenants.grace} en période de grâce`,
            tenants.expired > 0 && plural(tenants.expired, "expirée"),
            tenants.suspended > 0 && plural(tenants.suspended, "suspendue"),
          ].filter(Boolean).join(", ")}
        />
        <KpiCard
          title="Abonnements Facturier par mois"
          value={formatFcfa(overview.mrrEstimateXaf)}
          variant="emerald"
          icon={<Repeat className="h-4 w-4" aria-hidden="true" />}
          description="Entreprises clientes en cours ; essais exclus, formules annuelles ramenées au mois"
        />
        <KpiCard
          title="Postes installés"
          value={formatNumber(fleet.totalDevices)}
          variant="blue"
          icon={<Laptop className="h-4 w-4" aria-hidden="true" />}
          delta={
            fleet.totalDevices === 0
              ? undefined
              : fleet.stale7d > 0
                ? { value: `${plural(fleet.stale7d, "poste")} sans nouvelle depuis plus de 7 jours` }
                : { value: "Tous vus depuis moins de 7 jours", isPositive: true }
          }
          description={fleet.totalDevices === 0 ? "Aucun poste relié pour le moment" : `${plural(fleet.activeLast24h, "vu")} ces dernières 24 heures`}
        />
        <KpiCard
          title="Documents émis aujourd'hui"
          value={formatNumber(todayMetrics.documentsCreated)}
          icon={<FileText className="h-4 w-4" aria-hidden="true" />}
          description={`Factures et devis, dont ${formatFcfa(todayMetrics.revenueXaf)} facturés`}
          sparklineData={overview.trend.map((t) => t.documents)}
        />
        <KpiCard
          title="Synchronisations aujourd'hui"
          value={formatNumber(todayMetrics.syncRuns)}
          variant={todayMetrics.syncErrors > 0 ? "amber" : "emerald"}
          icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />}
          description={
            todayMetrics.syncRuns === 0
              ? "Aucune synchronisation depuis minuit"
              : todayMetrics.syncErrors === 0
                ? "Aucun échec"
                : `${plural(todayMetrics.syncErrors, "échec")}, ${formatPercent(syncSuccessRate)} de réussite`
          }
          sparklineData={overview.trend.map((t) => t.syncRuns)}
        />
        <Link href="/admin/announcements?tab=alerts" className="block rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <KpiCard
            className="h-full"
            title="Alertes ouvertes"
            value={formatNumber(alerts.totalOpen)}
            variant={alerts.critical > 0 ? "rose" : alerts.totalOpen > 0 ? "amber" : "emerald"}
            icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
            description={
              alerts.totalOpen === 0
                ? "Rien à traiter"
                : alerts.critical > 0
                  ? `Dont ${plural(alerts.critical, "critique")}. Voir les alertes`
                  : "Voir les alertes"
            }
          />
        </Link>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 min-w-0">
        <RevenueTrendChart days={days.length} data={days.map((d) => ({ label: d.label, title: d.title, invoiced: d.revenueXaf, paid: d.paidXaf }))} />
        <SyncHealthChart days={days.length} data={days.map((d) => ({ label: d.label, title: d.title, success: Math.max(0, d.syncRuns - d.syncErrors), errors: d.syncErrors }))} />
      </div>

      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-foreground">Derniers postes vus</h2>
            <p className="text-xs text-muted-foreground">Les cinq postes qui ont donné signe de vie le plus récemment</p>
          </div>
          <Button asChild variant="outline" size="sm" className="text-xs">
            <Link href="/admin/sync">
              Tous les postes ({formatNumber(fleet.totalDevices)})
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </Button>
        </div>
        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Poste</th>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Système et version</th>
                  <th className={TABLE.th}>Dernière synchronisation</th>
                  <th className={TABLE.th}>État</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {fleetDevices.map((d) => {
                  const status = DEVICE_STATUS[d.lastStatus] ?? DEVICE_STATUS.pending;
                  return (
                    // Un même ordinateur peut servir deux entreprises : l'identifiant seul n'est pas unique.
                    <tr key={`${d.tenantId}:${d.deviceId}`} className={TABLE.row}>
                      <td className={`${TABLE.td} font-medium text-foreground`}>{d.deviceName || `Poste ${d.deviceId.slice(0, 8)}`}</td>
                      <td className={TABLE.td}>
                        <Link href={`/admin/tenants/${d.tenantId}`} className="text-foreground hover:text-primary hover:underline">{d.tenantName}</Link>
                      </td>
                      <td className={`${TABLE.td} text-muted-foreground`}>
                        {[d.os, d.appVersion && `version ${d.appVersion}`].filter(Boolean).join(", ") || "Non communiqué"}
                      </td>
                      <td className={`${TABLE.td} text-muted-foreground`} title={d.lastSyncAt ? formatDateTime(d.lastSyncAt) : undefined}>
                        {d.lastSyncAt ? formatRelative(d.lastSyncAt) : "Jamais"}
                      </td>
                      <td className={TABLE.td}><ToneBadge tone={status.tone}>{status.label}</ToneBadge></td>
                    </tr>
                  );
                })}
                {fleetDevices.length === 0 && (
                  <EmptyRow colSpan={5}>Aucun poste relié pour le moment. Un poste apparaît ici dès sa première synchronisation.</EmptyRow>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}

export default function AdminOverviewPage() {
  return (
    <div className="space-y-6">
      <HubPageHeader
        icon={LayoutDashboard}
        title="Centre de contrôle"
        description="Entreprises clientes, activité du jour, postes et alertes."
      >
        <RefreshButton />
        <Button asChild size="sm" className="text-xs">
          <Link href="/admin/tenants">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            Voir les entreprises
          </Link>
        </Button>
      </HubPageHeader>

      <Suspense fallback={<OverviewSkeleton />}>
        <OverviewContent />
      </Suspense>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-label="Chargement des indicateurs">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="h-32 rounded-xl bg-card border border-border" />
        ))}
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="h-96 rounded-xl bg-card border border-border" />
        <div className="h-96 rounded-xl bg-card border border-border" />
      </div>
      <div className="h-72 rounded-2xl bg-card border border-border" />
    </div>
  );
}
