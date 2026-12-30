/**
 * Audit fonctionnel desktop + Hub du 24/12/2026 (ADR-0103) — régressions des correctifs desktop.
 *  - D1/D2/D3 : montant PDF sans « / », ville réelle, empreinte interne non présentée comme certification DGI.
 *  - D5 : taux de taxe bornés à 100 %.
 *  - D6 : écart d'arrondi de 1 FCFA absorbé par l'avoir « solde restant ».
 *  - D7/D8 : paramètres, livre et mouvements ré-étiquetés vers l'organisation Cloud (y compris les postes déjà rattachés).
 *  - D9/D13 : dernière erreur de synchronisation conservée ; bandeau de licence d'une organisation suspendue.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import db from '@/lib/db';
import { ALL_MIGRATIONS, runMigrations } from '@/lib/db/migrations';
import * as authApi from '@/lib/api/auth';
import { formatCurrencyPDF, generateHash } from '@/components/pdf-document';
import { deriveCompanyCity } from '@/lib/constants/company';
import { settingsSchema } from '@/lib/validations';
import { absorbRoundingGap } from '@/lib/services/CreditNoteService';
import { reconcileLocalTenantId } from '@/lib/api/tenant';
import { recordSyncOutcome, getCloudSyncStatus } from '@/lib/sync/CloudSyncService';
import { ensureSyncSchema } from '@/lib/sync/localSchema';
import { getLicenseBannerAction } from '@/app/actions/hub.actions';
import { ensureCloudAccountAction } from '@/app/actions/sync.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/cloud/cloudSyncPreference', () => ({ isCloudSyncEnabled: () => true }));

const TENANT = 'tenant-audit-1224';
const ADMIN = { userId: 'admin-audit-1224', name: 'Admin Audit', role: 'admin', tenantId: TENANT };

beforeEach(() => {
  ensureSyncSchema(db);
  for (const t of ['invoices', 'clients', 'ledger_entries', 'stock_movements', 'sync_meta']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST', ?)`).run(TENANT);
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES (?, 'admin_audit_1224', 'hash', 'Admin Audit', 'audit@1224.test', 'admin', 1, ?)`).run(ADMIN.userId, TENANT);
  vi.mocked(authApi.getSession).mockResolvedValue(ADMIN as never);
});

describe('D1/D2/D3 — PDF', () => {
  it('remplace l’espace fine insécable (U+202F) des milliers', () => {
    const out = formatCurrencyPDF(249900);
    expect(out).toBe('249 900 FCFA');
    expect(out).not.toMatch(/[\u202f\u00a0]/);
  });

  it('prend la ville de l’adresse, pas la rue', () => {
    expect(deriveCompanyCity('Boulevard Triomphal, Libreville')).toBe('Libreville');
    expect(deriveCompanyCity('Quartier Louis, Port-Gentil, Gabon')).toBe('Port-Gentil');
    expect(deriveCompanyCity('Rue 12, Bitam')).toBe('Bitam');
    expect(deriveCompanyCity('')).toBe('Libreville');
  });

  it('ne présente plus l’empreinte comme un code DGI', () => {
    const hash = generateHash({ number: 'FAC-001/TST/2026', date: '2026-12-24', total: 29795 } as never, 'facture');
    expect(hash).not.toContain('DGI');
    expect(hash).toMatch(/^Empreinte interne \(non fiscale\) : [0-9A-F]{4}-[0-9A-F]{4}-\d{3}$/);
  });
});

describe('D5 — taux de taxe bornés', () => {
  const base = { companyName: 'Société', tvaRate: 18, cssRate: 1, tpsRate: 9.5 };
  it('refuse une TVA de 250 %', () => {
    const res = settingsSchema.safeParse({ ...base, tvaRate: 250 });
    expect(res.success).toBe(false);
    if (!res.success) expect(JSON.stringify(res.error.flatten().fieldErrors)).toContain('100 %');
  });
  it('accepte 100 % et refuse 100,5 % de CSS', () => {
    expect(settingsSchema.safeParse({ ...base, tvaRate: 100 }).error?.flatten().fieldErrors.tvaRate).toBeUndefined();
    expect(settingsSchema.safeParse({ ...base, cssRate: 100.5 }).error?.flatten().fieldErrors.cssRate).toBeDefined();
  });
});

describe('D6 — écart d’arrondi de l’avoir', () => {
  it('absorbe 1 FCFA dans la TVA pour solder la facture', () => {
    const computed = { subtotal: 100, taxBase: 101, tvaAmount: 18, tpsAmount: 0, cssAmount: 1, total: 119 };
    absorbRoundingGap(computed, 120);
    expect(computed).toMatchObject({ tvaAmount: 19, total: 120 });
  });
  it('ne touche à rien au-delà de 1 FCFA ni quand le reste est couvert', () => {
    const a = { subtotal: 100, taxBase: 101, tvaAmount: 18, tpsAmount: 0, cssAmount: 1, total: 119 };
    absorbRoundingGap(a, 125);
    expect(a.total).toBe(119);
    absorbRoundingGap(a, 119);
    expect(a.total).toBe(119);
  });
});

describe('D8 — ré-étiquetage vers l’organisation Cloud', () => {
  const CLOUD = 'cloud-tenant-1224';
  it('ré-étiquette paramètres, livre et mouvements au premier rattachement', () => {
    db.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount) VALUES ('le-1', ?, '2026-12-24', 'IN', 'Vente', 'Recette', 1000)`).run(TENANT);
    reconcileLocalTenantId(CLOUD, TENANT);
    expect((db.prepare('SELECT tenant_id FROM settings WHERE id = 1').get() as { tenant_id: string }).tenant_id).toBe(CLOUD);
    expect((db.prepare("SELECT tenant_id FROM ledger_entries WHERE id = 'le-1'").get() as { tenant_id: string }).tenant_id).toBe(CLOUD);
  });

  it('répare un poste déjà rattaché (organisation orpheline) sans toucher une organisation portée par un utilisateur', () => {
    db.prepare(`UPDATE users SET tenant_id = ? WHERE id = ?`).run(CLOUD, ADMIN.userId);
    db.prepare(`UPDATE settings SET tenant_id = 'ancienne-org-locale' WHERE id = 1`).run();
    db.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount) VALUES ('le-2', 'ancienne-org-locale', '2026-12-24', 'OUT', 'Achat', 'Dépense', 500)`).run();
    db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, role, is_active, tenant_id) VALUES ('autre-1224', 'autre_1224', 'hash', 'Autre', 'user', 1, 'autre-org')`).run();
    db.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount) VALUES ('le-3', 'autre-org', '2026-12-24', 'IN', 'Vente', 'Autre org', 700)`).run();

    reconcileLocalTenantId(CLOUD, null);

    expect((db.prepare('SELECT tenant_id FROM settings WHERE id = 1').get() as { tenant_id: string }).tenant_id).toBe(CLOUD);
    expect((db.prepare("SELECT tenant_id FROM ledger_entries WHERE id = 'le-2'").get() as { tenant_id: string }).tenant_id).toBe(CLOUD);
    expect((db.prepare("SELECT tenant_id FROM ledger_entries WHERE id = 'le-3'").get() as { tenant_id: string }).tenant_id).toBe('autre-org');
    db.prepare(`DELETE FROM users WHERE id = 'autre-1224'`).run();
  });
});

describe('D9/D13 — état de synchronisation et licence', () => {
  it('conserve la dernière erreur puis l’efface après un cycle réussi', () => {
    recordSyncOutcome('Synchronisation suspendue : accès suspendu par le Hub.');
    expect(getCloudSyncStatus().lastError).toContain('suspendue');
    expect(getCloudSyncStatus().lastErrorAt).not.toBeNull();
    recordSyncOutcome(null);
    expect(getCloudSyncStatus()).toMatchObject({ lastError: null, lastErrorAt: null });
  });

  it('annonce une organisation suspendue en consultation seule', async () => {
    db.prepare(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES (?, 'suspended')`).run(`license:status:${TENANT}`);
    const res = await getLicenseBannerAction();
    expect(res.success).toBe(true);
    expect(res.data).toMatchObject({ isReadOnly: true });
    expect(res.data?.message).toContain('suspendu');
  });

  it('ne crée pas de seconde organisation Cloud sur un poste déjà synchronisé', async () => {
    const bcrypt = (await import('bcryptjs')).default;
    db.prepare(`UPDATE users SET password = ? WHERE id = ?`).run(await bcrypt.hash('MotDePasse2026!', 4), ADMIN.userId);
    db.prepare(`INSERT OR REPLACE INTO sync_meta (key, value) VALUES ('last_sync_at', '2026-12-24T03:27:37.625Z')`).run();
    const res = await ensureCloudAccountAction('MotDePasse2026!');
    expect(res.success).toBe(false);
    expect(res.error).toContain('déjà rattaché');
  });

  it('refuse un mot de passe local invalide', async () => {
    const res = await ensureCloudAccountAction('mauvais');
    expect(res).toMatchObject({ success: false, error: 'Identifiants locaux invalides.' });
  });
});

describe('D10 — livre des comptes synchronisable (migration 0015)', () => {
  const syncCols = (d: InstanceType<typeof Database>) =>
    (d.prepare('PRAGMA table_info(ledger_entries)').all() as Array<{ name: string }>).map((c) => c.name);

  it('une base neuve, migrée jusqu’au bout, donne à ledger_entries ses colonnes de synchronisation', () => {
    const fresh = new Database(':memory:');
    runMigrations(fresh);
    expect(syncCols(fresh)).toEqual(expect.arrayContaining(['updated_at', 'synced_at']));
    fresh.close();
  });

  it('une base en version 14 reçoit les colonnes, horodate les écritures existantes et suit les suivantes', () => {
    const old = new Database(':memory:');
    runMigrations(old);
    old.exec('DROP TRIGGER IF EXISTS trg_ledger_entries_sync_ins; DROP TRIGGER IF EXISTS trg_ledger_entries_sync_upd; DROP TRIGGER IF EXISTS trg_ledger_entries_sync_del');
    old.exec('ALTER TABLE ledger_entries DROP COLUMN updated_at; ALTER TABLE ledger_entries DROP COLUMN synced_at');
    old.pragma('user_version = 14');
    old.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount) VALUES ('le-1', 't1', '2026-12-24', 'IN', 'Vente', 'Ancienne écriture', 1000)`).run();

    const report = runMigrations(old);
    expect(report.finalVersion).toBe(ALL_MIGRATIONS[ALL_MIGRATIONS.length - 1].version);
    expect(syncCols(old)).toEqual(expect.arrayContaining(['updated_at', 'synced_at']));
    const row = old.prepare(`SELECT updated_at, synced_at FROM ledger_entries WHERE id = 'le-1'`).get() as { updated_at: string | null; synced_at: string | null };
    expect(row.updated_at).toBeTruthy();
    expect(row.synced_at).toBeNull();

    old.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount) VALUES ('le-2', 't1', '2026-12-24', 'OUT', 'Achat', 'Nouvelle écriture', 500)`).run();
    expect((old.prepare(`SELECT updated_at FROM ledger_entries WHERE id = 'le-2'`).get() as { updated_at: string | null }).updated_at).toBeTruthy();
    old.close();
  });
});
