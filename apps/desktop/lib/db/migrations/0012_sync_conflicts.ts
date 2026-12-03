import Database from 'better-sqlite3';
import { Migration } from './types';

/**
 * Migration 0012 — Conflits de synchronisation (Mission 06, ADR-0089).
 *
 * Remplace les « résolutions » destructrices (suppression, renumérotation) par un
 * enregistrement NON destructif : le document concerné est conservé tel quel et le conflit
 * reste visible jusqu'à son arbitrage. Migration purement additive et idempotente.
 *
 *  - record_id : document concerné (envoi : document local retenu ; import : document distant refusé)
 *  - other_id  : autre document en cause quand il est connu (import : document local portant le numéro)
 *  - kind      : 'push_number_collision' | 'pull_number_collision' | 'tombstone_blocked'
 */
export function ensureSyncConflictsTable(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sync_conflicts (
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      kind TEXT NOT NULL,
      other_id TEXT,
      number TEXT,
      tenant_id TEXT,
      detail TEXT,
      first_seen_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      occurrences INTEGER NOT NULL DEFAULT 1,
      resolved_at TEXT,
      replayed_at TEXT,
      PRIMARY KEY (table_name, record_id, kind)
    );
    CREATE INDEX IF NOT EXISTS idx_sync_conflicts_open ON sync_conflicts (table_name, kind, resolved_at);
  `);
}

export const migration0012: Migration = {
  version: 12,
  name: '0012_sync_conflicts',
  up(db: Database.Database) {
    ensureSyncConflictsTable(db);
  },
};
