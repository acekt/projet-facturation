import db from '@/lib/db';
import { SYNC_TABLES } from './localSchema';
import { quarantineActiveSql } from './CloudSyncService';
import { ensureSyncConflictsTable } from '@/lib/db/migrations/0012_sync_conflicts';

/**
 * Problèmes de synchronisation de l'organisation, pour l'écran d'administration (ADR-0098, complément P3).
 *
 *  - Échecs d'envoi (`sync_failures`) : seules les lignes locales de l'organisation sont listées (jointure sur la
 *    table d'origine filtrée par `tenant_id`). Une table sans `tenant_id` n'est jamais lue.
 *  - Conflits de numérotation ouverts (`sync_conflicts`, ADR-0089) : lecture seule. Les arbitrer (renuméroter un
 *    document) reste une décision humaine non tranchée ; cet écran ne modifie aucun document.
 */
export interface SyncFailureItem {
  table: string;
  recordId: string;
  label: string | null;
  error: string;
  attempts: number;
  lastAttemptAt: string;
  /** Vrai : la ligne n'est plus envoyée tant qu'elle n'est pas modifiée, réessayée ou que le délai n'est pas écoulé. */
  quarantined: boolean;
}

export interface SyncConflictItem {
  table: string;
  recordId: string;
  kind: string;
  number: string | null;
  detail: string | null;
  firstSeenAt: string;
  occurrences: number;
}

const LABEL_COLUMNS = ['number', 'name', 'companyName', 'description', 'details'];

function columnsOf(table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
}

function syncTable(table: string) {
  return SYNC_TABLES.find((t) => t.local === table);
}

export function listSyncFailures(tenantId: string): SyncFailureItem[] {
  const items: SyncFailureItem[] = [];
  for (const cfg of SYNC_TABLES) {
    const cols = columnsOf(cfg.local);
    if (!cols.includes('tenant_id') || !cols.includes('updated_at')) continue;
    const labelCol = LABEL_COLUMNS.find((c) => cols.includes(c));
    const ownId = cfg.singleton ? "'1'" : `CAST(${cfg.local}.id AS TEXT)`;
    const rows = db.prepare(`
      SELECT f.record_id AS recordId, f.error, f.attempts, f.last_attempt_at AS lastAttemptAt,
             ${labelCol ? `${cfg.local}.${labelCol}` : 'NULL'} AS label,
             CASE WHEN ${quarantineActiveSql(cfg.local)} THEN 1 ELSE 0 END AS quarantined
      FROM sync_failures f
      JOIN ${cfg.local} ON ${ownId} = f.record_id
      WHERE f.table_name = ? AND ${cfg.local}.tenant_id = ?
      ORDER BY f.last_attempt_at DESC
    `).all(cfg.local, tenantId) as Array<Omit<SyncFailureItem, 'table' | 'quarantined' | 'label'> & { label: unknown; quarantined: number }>;
    for (const r of rows) {
      items.push({
        table: cfg.local,
        recordId: r.recordId,
        label: r.label == null ? null : String(r.label),
        error: r.error,
        attempts: r.attempts,
        lastAttemptAt: r.lastAttemptAt,
        quarantined: r.quarantined === 1,
      });
    }
  }
  return items.sort((a, b) => (a.lastAttemptAt < b.lastAttemptAt ? 1 : -1));
}

export function listOpenConflicts(tenantId: string): SyncConflictItem[] {
  ensureSyncConflictsTable(db);
  return (db.prepare(`
    SELECT table_name AS "table", record_id AS recordId, kind, number, detail, first_seen_at AS firstSeenAt, occurrences
    FROM sync_conflicts WHERE resolved_at IS NULL AND tenant_id = ? ORDER BY first_seen_at
  `).all(tenantId) as SyncConflictItem[]);
}

/**
 * Lève l'échec d'envoi d'une ligne de l'organisation : elle repartira à la prochaine synchronisation (elle est
 * toujours « à envoyer »). Aucune donnée métier n'est modifiée. Renvoie le libellé de la ligne, ou `null` si la
 * ligne n'appartient pas à l'organisation ou n'a pas d'échec enregistré.
 */
export function releaseSyncFailure(tenantId: string, table: string, recordId: string): { label: string | null } | null {
  const cfg = syncTable(table);
  if (!cfg) return null;
  const cols = columnsOf(cfg.local);
  if (!cols.includes('tenant_id')) return null;
  const labelCol = LABEL_COLUMNS.find((c) => cols.includes(c));
  const ownId = cfg.singleton ? "'1'" : `CAST(${cfg.local}.id AS TEXT)`;
  const row = db.prepare(`
    SELECT ${labelCol ? `${cfg.local}.${labelCol}` : 'NULL'} AS label
    FROM sync_failures f JOIN ${cfg.local} ON ${ownId} = f.record_id
    WHERE f.table_name = ? AND f.record_id = ? AND ${cfg.local}.tenant_id = ?
  `).get(cfg.local, recordId, tenantId) as { label: unknown } | undefined;
  if (!row) return null;
  db.prepare('DELETE FROM sync_failures WHERE table_name = ? AND record_id = ?').run(cfg.local, recordId);
  return { label: row.label == null ? null : String(row.label) };
}
