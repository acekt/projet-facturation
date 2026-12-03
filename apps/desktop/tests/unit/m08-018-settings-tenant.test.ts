/**
 * M08-018 (ADR-0091) : sur une base neuve, `settings.tenant_id` doit exister, sinon la configuration
 * initiale d'un poste neuf échoue (« table settings has no column named tenant_id »).
 */
import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import db from '@/lib/db';
import { runMigrations, ALL_MIGRATIONS } from '@/lib/db/migrations';
import { migration0013 } from '@/lib/db/migrations/0013_settings_tenant_id';
import { SetupService } from '@/lib/services/SetupService';

const hasTenantColumn = (d: Database.Database) =>
  (d.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).some((c) => c.name === 'tenant_id');

describe('M08-018 — settings.tenant_id', () => {
  it('une base neuve, migrée jusqu\'au bout, possède settings.tenant_id', () => {
    const fresh = new Database(':memory:');
    runMigrations(fresh);
    expect(Number(fresh.pragma('user_version', { simple: true }))).toBe(ALL_MIGRATIONS[ALL_MIGRATIONS.length - 1].version);
    expect(hasTenantColumn(fresh)).toBe(true);
    fresh.close();
  });

  it('une base en version 12 sans la colonne la reçoit, rattachée à l\'organisation de l\'administrateur, sans autre changement', () => {
    const old = new Database(':memory:');
    runMigrations(old);
    // Reconstitue l'état d'avant la correction : version 12, settings sans tenant_id.
    old.exec('ALTER TABLE settings DROP COLUMN tenant_id');
    old.pragma('user_version = 12');
    old.prepare("INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate) VALUES (1, 'Société ancienne', 18, 9.5, 1)").run();
    old.prepare("INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('adm', 'adm', 'x', 'Admin', 'a@b.test', 'admin', 1, 'tenant-ancien')").run();
    expect(hasTenantColumn(old)).toBe(false);

    const report = runMigrations(old);
    expect(report.appliedCount).toBe(ALL_MIGRATIONS.filter((m) => m.version > 12).length);
    expect(hasTenantColumn(old)).toBe(true);
    const row = old.prepare('SELECT companyName, tenant_id FROM settings WHERE id = 1').get() as { companyName: string; tenant_id: string };
    expect(row).toEqual({ companyName: 'Société ancienne', tenant_id: 'tenant-ancien' });

    // Idempotente : la rejouer ne change rien.
    expect(() => migration0013.up(old)).not.toThrow();
    old.close();
  });

  it('la configuration initiale d\'un poste neuf réussit', () => {
    db.prepare('DELETE FROM users').run();
    db.prepare('DELETE FROM settings').run();
    expect(SetupService.isInitialized()).toBe(false);
    const r = SetupService.initializeApp(
      { companyName: 'Société neuve (fictive)', name: 'Admin Neuf', email: 'admin@neuf.test', username: 'admin.neuf', tvaRate: 18, cssRate: 1, tpsRate: 9.5 },
      '$2a$10$abcdefghijklmnopqrstuuJ9i9i9i9i9i9i9i9i9i9i9i9i9i9i9i'
    );
    expect(SetupService.isInitialized()).toBe(true);
    const settings = db.prepare('SELECT companyName, tenant_id FROM settings WHERE id = 1').get() as { companyName: string; tenant_id: string };
    expect(settings).toEqual({ companyName: 'Société neuve (fictive)', tenant_id: r.tenantId });
  });
});
