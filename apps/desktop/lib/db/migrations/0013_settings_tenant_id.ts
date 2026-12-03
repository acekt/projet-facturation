import Database from 'better-sqlite3';
import { Migration } from './types';

/**
 * M08-018 (ADR-0091) — `settings.tenant_id` n'était créée par aucune migration : seule la migration
 * des données anciennes (`migrateLegacyDatabase`) l'ajoutait, et uniquement sur une base ancienne.
 * Sur un poste neuf, la configuration initiale (`SettingsRepository.upsertInitialSettings`) échouait
 * donc avec « table settings has no column named tenant_id ».
 *
 * Migration ADDITIVE et idempotente :
 *  - ajoute la colonne si elle manque ;
 *  - si la ligne de paramètres existe sans organisation, lui rattache celle du premier administrateur
 *    (même règle que `migrateLegacyDatabase`). Aucune autre donnée n'est modifiée.
 */
export const migration0013: Migration = {
  version: 13,
  name: '0013_settings_tenant_id',
  up(db: Database.Database) {
    const cols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
    if (cols.length === 0) return;
    if (!cols.includes('tenant_id')) {
      db.prepare('ALTER TABLE settings ADD COLUMN tenant_id TEXT').run();
    }
    db.prepare(`
      UPDATE settings
         SET tenant_id = (SELECT tenant_id FROM users
                           WHERE role = 'admin' AND tenant_id IS NOT NULL AND tenant_id != ''
                           ORDER BY rowid LIMIT 1)
       WHERE id = 1
         AND (tenant_id IS NULL OR tenant_id = '')
         AND EXISTS (SELECT 1 FROM users WHERE role = 'admin' AND tenant_id IS NOT NULL AND tenant_id != '')
    `).run();
  },
};
