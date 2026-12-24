import Database from 'better-sqlite3';
import { Migration } from './types';
import { ensureSyncSchema } from '../../sync/localSchema';

/**
 * Audit 24/12 (D10, ADR-0103) — le livre des comptes rejoint la synchronisation Cloud.
 *
 * `ensureSyncSchema` n'était appelée que par la migration 0003, exécutée AVANT la création de
 * `ledger_entries` (0005) : la table n'a donc jamais reçu les colonnes `updated_at` / `synced_at` ni les
 * triggers d'horodatage, et la synchronisation échouait (« no such column: updated_at »).
 * On rejoue `ensureSyncSchema`, idempotente, pour toutes les tables de SYNC_TABLES.
 * Les écritures existantes reçoivent un `updated_at` et partiront au prochain envoi.
 */
export const migration0015: Migration = {
  version: 15,
  name: '0015_ledger_entries_sync',
  up(db: Database.Database) {
    ensureSyncSchema(db);
  },
};
