import Database from 'better-sqlite3';
import { Migration } from './types';

export const migration0011: Migration = {
  version: 11,
  name: '0011_smtp_from_email',
  up(db: Database.Database) {
    const columns = [
      'ALTER TABLE settings ADD COLUMN smtpFromEmail TEXT',
    ];

    for (const sql of columns) {
      try {
        db.prepare(sql).run();
      } catch {
        // Colonne déjà présente (idempotent)
      }
    }
  },
};

