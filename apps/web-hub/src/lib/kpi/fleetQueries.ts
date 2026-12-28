import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";

export interface SyncDeviceDetail {
  deviceId: string;
  tenantId: string;
  tenantName: string;
  deviceName: string | null;
  os: string | null;
  appVersion: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  lastSyncAt: string | null;
  lastStatus: "success" | "error" | "pending";
  metadata?: Record<string, any>;
  stalenessCategory: "active_24h" | "moderate_7d" | "stale_gt_7d";
  daysSinceLastSeen: number;
}

export interface SyncRunDetail {
  id: string;
  tenantId: string;
  tenantName: string;
  deviceId: string;
  startedAt: string;
  completedAt: string | null;
  durationMs: number;
  pushed: number;
  pulled: number;
  deleted: number;
  skipped: number;
  errorCount: number;
  errors: any[];
  appVersion: string | null;
  os: string | null;
  createdAt: string;
}

export interface DetailedSyncFleetData {
  summary: {
    totalDevices: number;
    activeLast24h: number;
    active1to7d: number;
    stale7d: number;
    errorDevices: number;
    avgDurationMs: number;
    p95DurationMs: number;
    runsLast24h: number;
    errorsLast24h: number;
    totalPushedLast24h: number;
    totalPulledLast24h: number;
    /** null : aucune synchronisation sur 24 h (et non « 100 % de réussite »). */
    successRate24h: number | null;
  };
  devices: SyncDeviceDetail[];
  /** Les 100 dernières synchronisations, toutes entreprises. */
  recentRuns: SyncRunDetail[];
  /** Les 100 dernières synchronisations en erreur des 7 derniers jours. */
  recentErrors: SyncRunDetail[];
}

/**
 * Calcule le 95ème percentile d'une série de durées en millisecondes.
 */
export function calculateP95(durations: number[]): number {
  if (!durations || durations.length === 0) return 0;
  const sorted = [...durations].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil(0.95 * sorted.length) - 1)
  );
  return Math.round(sorted[index]);
}

const RUN_COLUMNS =
  "id, tenant_id, device_id, started_at, completed_at, duration_ms, pushed, pulled, deleted, skipped, error_count, errors, app_version, os, created_at, tenants(name)";

function toRun(r: any): SyncRunDetail {
  return {
    id: r.id,
    tenantId: r.tenant_id,
    tenantName: r.tenants?.name || "Entreprise inconnue",
    deviceId: r.device_id,
    startedAt: r.started_at,
    completedAt: r.completed_at,
    durationMs: Number(r.duration_ms) || 0,
    pushed: Number(r.pushed) || 0,
    pulled: Number(r.pulled) || 0,
    deleted: Number(r.deleted) || 0,
    skipped: Number(r.skipped) || 0,
    errorCount: Number(r.error_count) || 0,
    errors: Array.isArray(r.errors) ? r.errors : [],
    appVersion: r.app_version || null,
    os: r.os || null,
    createdAt: r.created_at,
  };
}

/**
 * Récupération brute de l'état du parc sans accès aux cookies.
 * ADR-0106 : les indicateurs « 24 h » étaient calculés sur les 100 dernières synchronisations seulement ; ils portent
 * maintenant sur toutes celles des dernières 24 heures.
 */
async function fetchDetailedSyncFleetRaw(): Promise<DetailedSyncFleetData> {
  const supabase = createAdminClient();
  const now = Date.now();
  const since24h = new Date(now - 86_400_000).toISOString();
  const since7d = new Date(now - 7 * 86_400_000).toISOString();

  const [deviceRows, runs24h, recentResult, errorResult] = await Promise.all([
    fetchAll<any>("postes", (from, to, count) =>
      supabase
        .from("sync_devices")
        .select("device_id, tenant_id, device_name, os, app_version, first_seen_at, last_seen_at, last_sync_at, last_status, metadata, tenants(name)", count)
        .order("last_seen_at", { ascending: false })
        .order("device_id")
        .order("tenant_id")
        .range(from, to)),
    fetchAll<any>("synchronisations des 24 dernières heures", (from, to, count) =>
      supabase.from("sync_runs").select("id, duration_ms, pushed, pulled, error_count", count).gte("created_at", since24h).order("id").range(from, to)),
    supabase.from("sync_runs").select(RUN_COLUMNS).order("created_at", { ascending: false }).limit(100),
    supabase.from("sync_runs").select(RUN_COLUMNS).gt("error_count", 0).gte("created_at", since7d).order("created_at", { ascending: false }).limit(100),
  ]);

  const devices: SyncDeviceDetail[] = deviceRows.map((d) => {
    const age = Math.max(0, now - new Date(d.last_seen_at).getTime());
    return {
      deviceId: d.device_id,
      tenantId: d.tenant_id,
      tenantName: d.tenants?.name || "Entreprise inconnue",
      deviceName: d.device_name || null,
      os: d.os || null,
      appVersion: d.app_version || null,
      firstSeenAt: d.first_seen_at,
      lastSeenAt: d.last_seen_at,
      lastSyncAt: d.last_sync_at || null,
      lastStatus: d.last_status || "pending",
      metadata: d.metadata || {},
      stalenessCategory: age > 7 * 86_400_000 ? "stale_gt_7d" : age > 86_400_000 ? "moderate_7d" : "active_24h",
      daysSinceLastSeen: Math.floor(age / 86_400_000),
    };
  });

  const durations = runs24h.map((r) => Number(r.duration_ms) || 0).filter((d) => d > 0);
  const errorsLast24h = runs24h.filter((r) => Number(r.error_count) > 0).length;
  const sum = (key: "pushed" | "pulled") => runs24h.reduce((s, r) => s + (Number(r[key]) || 0), 0);

  return {
    summary: {
      totalDevices: devices.length,
      activeLast24h: devices.filter((d) => d.stalenessCategory === "active_24h").length,
      active1to7d: devices.filter((d) => d.stalenessCategory === "moderate_7d").length,
      stale7d: devices.filter((d) => d.stalenessCategory === "stale_gt_7d").length,
      errorDevices: devices.filter((d) => d.lastStatus === "error").length,
      avgDurationMs: durations.length > 0 ? Math.round(durations.reduce((s, d) => s + d, 0) / durations.length) : 0,
      p95DurationMs: calculateP95(durations),
      runsLast24h: runs24h.length,
      errorsLast24h,
      totalPushedLast24h: sum("pushed"),
      totalPulledLast24h: sum("pulled"),
      successRate24h: runs24h.length > 0 ? Math.round(((runs24h.length - errorsLast24h) / runs24h.length) * 100) : null,
    },
    devices,
    recentRuns: (unwrap("dernières synchronisations", recentResult) || []).map(toRun),
    recentErrors: (unwrap("synchronisations en erreur", errorResult) || []).map(toRun).filter((r) => r.errorCount > 0),
  };
}

/**
 * Cache intermédiaire sur le Data Cache Next.js (Vercel Edge / Node).
 * Revalidation toutes les 15s avec tag d'invalidation 'hub-sync'.
 */
const getCachedDetailedSyncFleet = unstable_cache(
  fetchDetailedSyncFleetRaw,
  ["hub-detailed-sync-fleet"],
  {
    revalidate: 15,
    tags: ["hub-fleet", "hub-sync"],
  }
);

/**
 * Point d'entrée sécurisé pour les composants serveur du Hub.
 * Valide l'authentification Superadmin puis sert les métriques de la flotte depuis le Data Cache en 0ms.
 */
export const getDetailedSyncFleet = cache(async (): Promise<DetailedSyncFleetData> => {
  await requireSuperadmin();
  return getCachedDetailedSyncFleet();
});
