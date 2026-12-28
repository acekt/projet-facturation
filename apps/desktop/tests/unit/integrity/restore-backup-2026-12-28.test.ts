/**
 * ADR-0105 (lot D) — restauration d'une sauvegarde depuis Paramètres > Système : contrôle, sauvegarde de
 * sécurité, copie préparée, échange au démarrage, ancienne base conservée. Bases TEMPORAIRES uniquement.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__restoreDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});

import { createVerifiedBackup, listBackups } from '@/lib/backup';
import { inspectBackup, scheduleRestore, readRestoreStatus, cancelPendingRestore, listRestorableBackups } from '@/lib/restore';
import { applyPendingRestore, restorePaths } from '@/lib/db/restore-apply';
import { ALL_MIGRATIONS } from '@/lib/db/migrations';

const APP_VERSION = Math.max(...ALL_MIGRATIONS.map((m) => m.version));
const TENANT = 'tenant-restore';
const opened: Database.Database[] = [];

function makeDb(file: string, tenant: string | null = TENANT, version = APP_VERSION): Database.Database {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, tenant_id TEXT, role TEXT DEFAULT 'admin', is_active INTEGER DEFAULT 1, deletedAt TEXT);
    CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, number TEXT, created_at TEXT, deletedAt TEXT);
    CREATE TABLE IF NOT EXISTS quotes (id TEXT PRIMARY KEY, created_at TEXT, deletedAt TEXT);
    CREATE TABLE IF NOT EXISTS clients (id TEXT PRIMARY KEY, deletedAt TEXT);
    CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, deletedAt TEXT);
  `);
  db.pragma(`user_version = ${version}`);
  if (tenant) db.prepare('INSERT OR IGNORE INTO users (id, tenant_id) VALUES (?, ?)').run('admin', tenant);
  opened.push(db);
  return db;
}
const addInvoices = (db: Database.Database, from: number, n: number) => {
  for (let i = from; i < from + n; i++) db.prepare('INSERT INTO invoices (id, number, created_at) VALUES (?, ?, ?)').run(`inv-${i}`, `FAC-${i}`, `2026-12-${String(10 + i).padStart(2, '0')}`);
};
const invoiceCount = (file: string) => {
  const d = new Database(file, { readonly: true });
  const n = (d.prepare('SELECT COUNT(*) n FROM invoices').get() as { n: number }).n;
  d.close();
  return n;
};

function setup() {
  const dir = makeWorkDir('restore-');
  const dbPath = path.join(dir, 'database.sqlite');
  const db = makeDb(dbPath);
  (globalThis as any).__restoreDb = db;
  delete process.env.ELECTRON_USERDATA_PATH;
  return { dir, dbPath, db, backups: path.join(dir, 'backups') };
}

afterEach(() => {
  for (const d of opened.splice(0)) {
    try { d.close(); } catch { /* déjà fermée */ }
  }
});

describe('restauration de sauvegarde (ADR-0105)', () => {
  it('scénario complet : sauvegarde → nouvelles saisies → restauration au démarrage, ancienne base conservée', async () => {
    const { dbPath, db, backups } = setup();
    addInvoices(db, 1, 3);
    const backup = await createVerifiedBackup(backups, 'manual');
    addInvoices(db, 4, 2);

    const name = path.basename(backup);
    const inspection = inspectBackup(name, TENANT);
    expect(inspection?.problems).toEqual([]);
    expect(inspection?.counts.invoices).toBe(3);
    expect(inspection?.integrityOk).toBe(true);

    const res = await scheduleRestore(name, { userId: 'admin', name: 'Admin', tenantId: TENANT });
    expect(res.ok, JSON.stringify(res)).toBe(true);
    const p = restorePaths(dbPath);
    expect(fs.existsSync(p.marker)).toBe(true);
    expect(fs.existsSync(p.staged)).toBe(true);
    if (res.ok) expect(invoiceCount(res.safetyBackup), "la sauvegarde de sécurité contient l'état courant").toBe(5);
    expect(readRestoreStatus().pending?.source).toBe(name);
    expect((await scheduleRestore(name, { userId: 'admin', tenantId: TENANT })).ok, 'une seule restauration en attente').toBe(false);

    // Arrêt de l'application, puis démarrage : l'échange se fait avant l'ouverture de la base.
    db.close();
    const result = applyPendingRestore(dbPath);
    expect(result?.status).toBe('success');
    expect(invoiceCount(dbPath)).toBe(3);
    expect(result?.previousDatabase && invoiceCount(result.previousDatabase), 'ancienne base mise de côté, intacte').toBe(5);
    expect(fs.existsSync(p.marker)).toBe(false);
    expect(fs.existsSync(p.staged)).toBe(false);

    // Le compte rendu est lisible par l'écran après redémarrage.
    (globalThis as any).__restoreDb = makeDb(dbPath);
    expect(readRestoreStatus().lastResult?.status).toBe('success');
    expect(readRestoreStatus().pending).toBeNull();
  });

  it("refuse une sauvegarde d'une autre organisation, d'un schéma plus récent, ou hors du dossier des sauvegardes", async () => {
    const { db, backups } = setup();
    addInvoices(db, 1, 1);
    const own = path.basename(await createVerifiedBackup(backups, 'manual'));
    expect(inspectBackup(own, 'autre-organisation')?.problems.join(' ')).toMatch(/autre organisation/);

    db.pragma(`user_version = ${APP_VERSION + 1}`);
    const newer = path.basename(await createVerifiedBackup(backups, 'manual', 20));
    expect(inspectBackup(newer, TENANT)?.problems.join(' ')).toMatch(/version plus récente/);

    expect(inspectBackup('../database.sqlite', TENANT)).toBeNull();
    expect(inspectBackup('inexistant.sqlite', TENANT)).toBeNull();
    expect((await scheduleRestore('../database.sqlite', { userId: 'admin', tenantId: TENANT })).ok).toBe(false);
  });

  it("refuse une sauvegarde sans administrateur actif (faite avant la configuration du poste)", async () => {
    const { db, backups } = setup();
    db.prepare("UPDATE users SET is_active = 0").run();
    const name = path.basename(await createVerifiedBackup(backups, 'daily'));
    expect(inspectBackup(name, TENANT)?.problems.join(' ')).toMatch(/sans administrateur actif/);
  });

  it('une sauvegarde plus ancienne (schéma inférieur) est acceptée avec un avertissement', async () => {
    const { db, backups } = setup();
    db.pragma(`user_version = ${APP_VERSION - 1}`);
    const old = path.basename(await createVerifiedBackup(backups, 'manual'));
    const i = inspectBackup(old, TENANT);
    expect(i?.problems).toEqual([]);
    expect(i?.warnings.join(' ')).toMatch(/mise à niveau/);
  });

  it('copie endommagée au démarrage : la base courante reste en place et l’échec est signalé', async () => {
    const { dbPath, db, backups } = setup();
    addInvoices(db, 1, 2);
    const name = path.basename(await createVerifiedBackup(backups, 'manual'));
    expect((await scheduleRestore(name, { userId: 'admin', tenantId: TENANT })).ok).toBe(true);
    db.close();
    fs.writeFileSync(restorePaths(dbPath).staged, 'pas une base sqlite');

    const result = applyPendingRestore(dbPath);
    expect(result?.status).toBe('failed');
    expect(invoiceCount(dbPath)).toBe(2);
    expect(fs.existsSync(restorePaths(dbPath).marker)).toBe(false);
    expect(fs.existsSync(restorePaths(dbPath).staged)).toBe(false);
  });

  it("annuler avant le redémarrage retire le marqueur et la copie ; sans marqueur, le démarrage ne fait rien", async () => {
    const { dbPath, db, backups } = setup();
    const name = path.basename(await createVerifiedBackup(backups, 'manual'));
    expect((await scheduleRestore(name, { userId: 'admin', tenantId: TENANT })).ok).toBe(true);
    expect(cancelPendingRestore()).toBe(true);
    expect(fs.existsSync(restorePaths(dbPath).staged)).toBe(false);
    db.close();
    expect(applyPendingRestore(dbPath)).toBeNull();
  });

  it('la sauvegarde de sécurité ne fait disparaître aucune sauvegarde existante', async () => {
    const { db, backups } = setup();
    for (let i = 0; i < 7; i++) {
      await createVerifiedBackup(backups, 'daily');
      await new Promise((r) => setTimeout(r, 5));
    }
    const before = listBackups(backups).length;
    const oldest = listRestorableBackups().at(-1)!.filename;
    expect((await scheduleRestore(oldest, { userId: 'admin', tenantId: TENANT })).ok).toBe(true);
    expect(listBackups(backups).length).toBe(before + 1);
    expect(listBackups(backups).some((b) => b.filename === oldest)).toBe(true);
    void db;
  });
});
