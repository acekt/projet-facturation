import type { SyncDeviceDetail, SyncRunDetail } from "@/lib/kpi/fleetQueries";

/** Synchronisations et postes de la page « Postes et synchronisation » (ADR-0109), sans affichage. */

export const RUNS_SHOWN = 100;

/** Synchronisations reçues en direct ajoutées à celles déjà chargées : sans doublon, la plus récente d'abord. */
export function mergeRuns(incoming: readonly SyncRunDetail[], loaded: readonly SyncRunDetail[]): SyncRunDetail[] {
  const seen = new Set<string>();
  return [...incoming, ...loaded]
    .filter((run) => !seen.has(run.id) && !!seen.add(run.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RUNS_SHOWN);
}

/** Le poste envoie des phrases ; une entrée d'une ancienne version peut être un objet. */
export const runErrorText = (error: unknown): string =>
  typeof error === "string" ? error : ((error as { message?: string } | null)?.message ?? JSON.stringify(error));

/** Ligne de `sync_runs` telle que la base l'envoie en direct. */
export interface SyncRunRow {
  id: string;
  tenant_id: string;
  device_id: string;
  started_at?: string | null;
  completed_at?: string | null;
  created_at?: string | null;
  duration_ms?: number | null;
  pushed?: number | null;
  pulled?: number | null;
  deleted?: number | null;
  skipped?: number | null;
  error_count?: number | null;
  errors?: unknown;
  app_version?: string | null;
  os?: string | null;
}

export function toLiveRun(row: SyncRunRow, tenantName: string): SyncRunDetail {
  const createdAt = row.created_at || new Date().toISOString();
  return {
    id: row.id,
    tenantId: row.tenant_id,
    tenantName,
    deviceId: row.device_id,
    startedAt: row.started_at || createdAt,
    completedAt: row.completed_at ?? null,
    durationMs: Number(row.duration_ms) || 0,
    pushed: Number(row.pushed) || 0,
    pulled: Number(row.pulled) || 0,
    deleted: Number(row.deleted) || 0,
    skipped: Number(row.skipped) || 0,
    errorCount: Number(row.error_count) || 0,
    errors: Array.isArray(row.errors) ? row.errors : [],
    appVersion: row.app_version || null,
    os: row.os || null,
    createdAt,
  };
}

export type DeviceFilter = "all" | SyncDeviceDetail["stalenessCategory"] | "error";
export const DEVICE_FILTERS: readonly DeviceFilter[] = ["all", "active_24h", "moderate_7d", "stale_gt_7d", "error"];

export const matchesDeviceFilter = (device: Pick<SyncDeviceDetail, "lastStatus" | "stalenessCategory">, filter: DeviceFilter): boolean =>
  filter === "all" || (filter === "error" ? device.lastStatus === "error" : device.stalenessCategory === filter);
