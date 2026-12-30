import Database from 'better-sqlite3';
import { Migration } from './types';

/**
 * ADR-0110 — modèle et couleur de la feuille A4, choisis par l'entreprise. Migration ADDITIVE et idempotente : les deux
 * colonnes restent vides, ce qui redonne la feuille d'origine. Aucun document ne change d'aspect à la mise à jour.
 */
export const migration0016: Migration = {
  version: 16,
  name: '0016_document_model',
  up(db: Database.Database) {
    const cols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
    if (cols.length === 0) return;
    for (const column of ['documentModel', 'documentColor']) {
      if (!cols.includes(column)) db.exec(`ALTER TABLE settings ADD COLUMN ${column} TEXT`);
    }
  },
};
