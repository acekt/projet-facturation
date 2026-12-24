import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";

export interface HubOverviewData {
  tenants: {
    total: number;
    active: number;
    trial: number;
    suspended: number;
    expired: number;
  };
  mrrEstimateXaf: number;
  fleet: {
    totalDevices: number;
    activeLast24h: number;
    stale7d: number;
    errorStatus: number;
  };
  todayMetrics: {
    documentsCreated: number;
    revenueXaf: number;
    syncRuns: number;
    syncErrors: number;
  };
  /** Organisations créées depuis le 1er du mois (UTC). */
  tenantsCreatedThisMonth: number;
  /**
   * Tendance réelle des 7 derniers jours (audit 24/12, H1 : les graphiques étaient calculés à partir de
   * coefficients fixes et de valeurs par défaut inventées). Chiffre d'affaires et encaissements : kpi_tenant_daily ;
   * synchronisations : sync_runs.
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

/**
 * Récupère les métriques de synthèse du Hub Super Admin sans accès aux cookies.
 */
async function fetchHubOverviewRaw(): Promise<HubOverviewData> {
  const supabase = createAdminClient();

  const todayIso = new Date().toISOString().slice(0, 10);
  const trendDays = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (6 - i));
    return d.toISOString().slice(0, 10);
  });
  const monthStartIso = `${todayIso.slice(0, 7)}-01`;

  // Exécution parallèle sans waterfall des 4 requêtes Supabase Cloud
  const [
    { data: tenantsData },
    { data: devicesData },
    { data: todayKpis },
    { data: alertsData },
    { data: weekKpis },
    { data: weekRuns },
  ] = await Promise.all([
    supabase
      .from("tenants")
      .select("id, status, plan_id, created_at, plans(price_xaf)"),
    supabase
      .from("sync_devices")
      .select("device_id, last_seen_at, last_status"),
    supabase
      .from("kpi_tenant_daily")
      .select("documents_created, total_revenue_xaf, sync_count, sync_errors_count")
      .eq("metric_date", todayIso),
    supabase
      .from("alerts")
      .select("id, severity, status")
      .eq("status", "open"),
    supabase
      .from("kpi_tenant_daily")
      .select("metric_date, documents_created, total_revenue_xaf, total_paid_xaf")
      .gte("metric_date", trendDays[0]),
    supabase
      .from("sync_runs")
      .select("started_at, error_count")
      .gte("started_at", `${trendDays[0]}T00:00:00Z`),
  ]);

  const tenants = {
    total: tenantsData?.length || 0,
    active: 0,
    trial: 0,
    suspended: 0,
    expired: 0,
  };

  let mrrEstimateXaf = 0;

  tenantsData?.forEach((t: any) => {
    const status = (t.status || "active").toLowerCase();
    if (status === "active") tenants.active++;
    else if (status === "trial") tenants.trial++;
    else if (status === "suspended") tenants.suspended++;
    else if (status === "expired") tenants.expired++;

    if (status === "active" && t.plans?.price_xaf) {
      mrrEstimateXaf += Number(t.plans.price_xaf);
    }
  });

  const now = Date.now();
  const h24Ago = now - 24 * 60 * 60 * 1000;
  const d7Ago = now - 7 * 24 * 60 * 60 * 1000;

  const fleet = {
    totalDevices: devicesData?.length || 0,
    activeLast24h: 0,
    stale7d: 0,
    errorStatus: 0,
  };

  devicesData?.forEach((d) => {
    const seen = new Date(d.last_seen_at).getTime();
    if (seen >= h24Ago) fleet.activeLast24h++;
    if (seen < d7Ago) fleet.stale7d++;
    if (d.last_status === "error") fleet.errorStatus++;
  });

  const todayMetrics = {
    documentsCreated: 0,
    revenueXaf: 0,
    syncRuns: 0,
    syncErrors: 0,
  };

  todayKpis?.forEach((k) => {
    todayMetrics.documentsCreated += k.documents_created || 0;
    todayMetrics.revenueXaf += Number(k.total_revenue_xaf) || 0;
    todayMetrics.syncRuns += k.sync_count || 0;
    todayMetrics.syncErrors += k.sync_errors_count || 0;
  });

  const trend = trendDays.map((date) => ({ date, revenueXaf: 0, paidXaf: 0, documents: 0, syncRuns: 0, syncErrors: 0 }));
  const byDate = new Map(trend.map((t) => [t.date, t]));
  weekKpis?.forEach((k: any) => {
    const t = byDate.get(String(k.metric_date).slice(0, 10));
    if (!t) return;
    t.revenueXaf += Number(k.total_revenue_xaf) || 0;
    t.paidXaf += Number(k.total_paid_xaf) || 0;
    t.documents += Number(k.documents_created) || 0;
  });
  weekRuns?.forEach((r: any) => {
    const t = byDate.get(String(r.started_at).slice(0, 10));
    if (!t) return;
    t.syncRuns += 1;
    if ((Number(r.error_count) || 0) > 0) t.syncErrors += 1;
  });
  // Synchronisations du jour lues en temps réel (sync_runs) : kpi_tenant_daily n'est consolidé qu'une fois par jour.
  const todayTrend = byDate.get(todayIso);
  if (todayTrend) {
    todayMetrics.syncRuns = todayTrend.syncRuns;
    todayMetrics.syncErrors = todayTrend.syncErrors;
  }

  const tenantsCreatedThisMonth = (tenantsData || []).filter(
    (t: any) => t.created_at && String(t.created_at).slice(0, 10) >= monthStartIso
  ).length;

  const alerts = {
    totalOpen: alertsData?.length || 0,
    critical: 0,
    warning: 0,
  };

  alertsData?.forEach((a) => {
    if (a.severity === "critical") alerts.critical++;
    else if (a.severity === "warning") alerts.warning++;
  });

  return {
    tenants,
    mrrEstimateXaf,
    fleet,
    todayMetrics,
    tenantsCreatedThisMonth,
    trend,
    alerts,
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

  const { data, error } = await supabase
    .from("sync_devices")
    .select(`
      device_id,
      tenant_id,
      device_name,
      os,
      app_version,
      first_seen_at,
      last_seen_at,
      last_sync_at,
      last_status,
      tenants(name)
    `)
    .order("last_seen_at", { ascending: false });

  if (error || !data) return [];

  return data.map((d: any) => ({
    deviceId: d.device_id,
    tenantId: d.tenant_id,
    tenantName: d.tenants?.name || "Inconnu",
    deviceName: d.device_name,
    os: d.os,
    appVersion: d.app_version,
    firstSeenAt: d.first_seen_at,
    lastSeenAt: d.last_seen_at,
    lastSyncAt: d.last_sync_at,
    lastStatus: d.last_status,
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
 * Récupère l'inventaire complet de la flotte de postes synchronisés.
 * Mémoïsé par requête via React.cache() et préchargé via unstable_cache.
 */
export const getFleetDevices = cache(async (): Promise<FleetDeviceItem[]> => {
  await requireSuperadmin();
  return getCachedFleetDevices();
});
