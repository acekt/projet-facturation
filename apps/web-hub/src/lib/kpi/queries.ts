import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { dayEndIso, dayStartIso, lastLocalDays, localDay } from "@/lib/format";
import { loadRecentDocuments } from "@/lib/kpi/documents";
import { evaluateAlerts } from "@/lib/kpi/alerts";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";
import {
  countedPayments, documentDay, invoiceBalances, isDraftStatus, isLive, licenceState, tenantMonthlyRevenue,
  type TenantState,
} from "@/lib/kpi/rules";

export interface HubOverviewData {
  /** Répartition par état réel (échéance comprise) : la somme des états donne le total. */
  tenants: { total: number } & Record<TenantState, number>;
  mrrEstimateXaf: number;
  fleet: {
    totalDevices: number;
    activeLast24h: number;
    stale7d: number;
    errorStatus: number;
  };
  /** Chiffres du jour (heure de Libreville). */
  todayMetrics: {
    documentsCreated: number;
    revenueXaf: number;
    syncRuns: number;
    syncErrors: number;
  };
  /** Entreprises créées depuis le 1er du mois (heure de Libreville). */
  tenantsCreatedThisMonth: number;
  /**
   * Tendance réelle des 7 derniers jours (audit 24/12, H1 : les graphiques étaient calculés à partir de
   * coefficients fixes et de valeurs par défaut inventées). ADR-0106 : lue dans les documents eux-mêmes, avec les
   * règles du poste. kpi_tenant_daily n'est consolidé que la nuit suivante : le jour même valait toujours 0.
   */
  trend: Array<{
    date: string;
    revenueXaf: number;
    paidXaf: number;
    documents: number;
    syncRuns: number;
    syncErrors: number;
  }>;
  alerts: {
    totalOpen: number;
    critical: number;
    warning: number;
  };
}

export interface FleetDeviceItem {
  deviceId: string;
  tenantId: string;
  tenantName: string;
  deviceName?: string | null;
  os?: string | null;
  appVersion?: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastSyncAt?: string | null;
  lastStatus: "success" | "error" | "pending";
}

interface DaySyncCount { runs: number; errors: number }

/**
 * Récupère les métriques de synthèse du Hub Super Admin sans accès aux cookies.
 */
async function fetchHubOverviewRaw(): Promise<HubOverviewData> {
  const supabase = createAdminClient();
  const now = Date.now();
  const today = localDay(now);
  const trendDays = lastLocalDays(7, now);
  const monthStart = `${today.slice(0, 7)}-01`;

  // Synchronisations comptées par la base (head + count) : aucune ligne n'est transférée.
  const countRuns = async (day: string, onlyErrors: boolean): Promise<number> => {
    let query = supabase
      .from("sync_runs")
      .select("id", { count: "exact", head: true })
      .gte("created_at", dayStartIso(day))
      .lte("created_at", dayEndIso(day));
    if (onlyErrors) query = query.gt("error_count", 0);
    const { count, error } = await query;
    unwrap("synchronisations", { data: count, error });
    return count || 0;
  };

  const [tenantRows, deviceRows, alertRows, documents, syncByDay] = await Promise.all([
    fetchAll<any>("entreprises", (from, to, count) =>
      supabase
        .from("tenants")
        .select("id, status, plan_id, created_at, license_expires_at, trial_ends_at, plans(price_xaf, billing_period)", count)
        .order("id")
        .range(from, to)),
    fetchAll<any>("postes", (from, to, count) =>
      supabase.from("sync_devices").select("device_id, tenant_id, last_seen_at, last_status", count).order("device_id").order("tenant_id").range(from, to)),
    evaluateAlerts(supabase).then(() => fetchAll<any>("alertes", (from, to, count) =>
      supabase.from("alerts").select("id, severity, status", count).eq("status", "open").order("id").range(from, to))),
    loadRecentDocuments(supabase, trendDays[0]),
    Promise.all(trendDays.map(async (day): Promise<DaySyncCount> => {
      const [runs, errors] = await Promise.all([countRuns(day, false), countRuns(day, true)]);
      return { runs, errors };
    })),
  ]);

  const tenants: HubOverviewData["tenants"] = { total: tenantRows.length, active: 0, trial: 0, grace: 0, suspended: 0, expired: 0 };
  let mrrEstimateXaf = 0;
  let tenantsCreatedThisMonth = 0;
  for (const t of tenantRows) {
    const { state } = licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now);
    tenants[state] += 1;
    mrrEstimateXaf += tenantMonthlyRevenue(t.status, state, t.plans);
    if (t.created_at && localDay(t.created_at) >= monthStart) tenantsCreatedThisMonth += 1;
  }

  const fleet = { totalDevices: deviceRows.length, activeLast24h: 0, stale7d: 0, errorStatus: 0 };
  for (const d of deviceRows) {
    const age = now - new Date(d.last_seen_at).getTime();
    if (age <= 86_400_000) fleet.activeLast24h++;
    if (age > 7 * 86_400_000) fleet.stale7d++;
    if (d.last_status === "error") fleet.errorStatus++;
  }

  const trend = trendDays.map((date, i) => ({
    date, revenueXaf: 0, paidXaf: 0, documents: 0, syncRuns: syncByDay[i].runs, syncErrors: syncByDay[i].errors,
  }));
  const byDay = new Map(trend.map((t) => [t.date, t]));
  const balances = invoiceBalances(documents.invoices, documents.payments, documents.creditNotes, today);
  for (const b of balances) {
    const t = byDay.get(b.day);
    if (!t) continue;
    t.revenueXaf += b.net;
    t.documents += 1;
  }
  for (const q of documents.quotes) {
    const t = isLive(q) && !isDraftStatus(q.status) ? byDay.get(documentDay(q)) : undefined;
    if (t) t.documents += 1;
  }
  for (const p of countedPayments(documents.payments, balances)) {
    const t = byDay.get(documentDay(p));
    if (t) t.paidXaf += Math.round(Number(p.amount) || 0);
  }
  const todayTrend = trend[trend.length - 1];

  return {
    tenants,
    mrrEstimateXaf: Math.round(mrrEstimateXaf),
    fleet,
    todayMetrics: {
      documentsCreated: todayTrend.documents,
      revenueXaf: todayTrend.revenueXaf,
      syncRuns: todayTrend.syncRuns,
      syncErrors: todayTrend.syncErrors,
    },
    tenantsCreatedThisMonth,
    trend,
    alerts: {
      totalOpen: alertRows.length,
      critical: alertRows.filter((a) => a.severity === "critical").length,
      warning: alertRows.filter((a) => a.severity === "warning").length,
    },
  };
}

const getCachedHubOverview = unstable_cache(
  fetchHubOverviewRaw,
  ["hub-overview-summary"],
  {
    revalidate: 30,
    tags: ["hub-overview", "hub-kpis"],
  }
);

/**
 * Récupère les métriques de synthèse du Hub Super Admin avec cache et 0ms latence.
 */
export const getHubOverview = cache(async (): Promise<HubOverviewData> => {
  await requireSuperadmin();
  return getCachedHubOverview();
});

async function fetchFleetDevicesRaw(): Promise<FleetDeviceItem[]> {
  const supabase = createAdminClient();
  const data = unwrap<any[]>("derniers postes", await supabase
    .from("sync_devices")
    .select("device_id, tenant_id, device_name, os, app_version, first_seen_at, last_seen_at, last_sync_at, last_status, tenants(name)")
    .order("last_seen_at", { ascending: false })
    .limit(5));

  return (data || []).map((d) => ({
    deviceId: d.device_id,
    tenantId: d.tenant_id,
    tenantName: d.tenants?.name || "Entreprise inconnue",
    deviceName: d.device_name,
    os: d.os,
    appVersion: d.app_version,
    firstSeenAt: d.first_seen_at,
    lastSeenAt: d.last_seen_at,
    lastSyncAt: d.last_sync_at,
    lastStatus: d.last_status || "pending",
  }));
}

const getCachedFleetDevices = unstable_cache(
  fetchFleetDevicesRaw,
  ["hub-fleet-devices-list"],
  {
    revalidate: 15,
    tags: ["hub-fleet", "hub-sync"],
  }
);

/**
 * Les 5 derniers postes vus, pour l'accueil. L'inventaire complet est dans la page « Postes et synchronisation ».
 * Mémoïsé par requête via React.cache() et préchargé via unstable_cache.
 */
export const getFleetDevices = cache(async (): Promise<FleetDeviceItem[]> => {
  await requireSuperadmin();
  return getCachedFleetDevices();
});
