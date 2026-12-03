/**
 * Mission 06 (P0-3) — sauvegardes cohérentes en mode WAL, restauration, rotation sûre,
 * sauvegarde pré-migration et arrêt propre du serveur. Bases TEMPORAIRES uniquement.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { spawnSync } from 'child_process';
import { createRequire } from 'module';
import { EventEmitter } from 'events';
import Database from 'better-sqlite3';
import { makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__integrityDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});

const require = createRequire(import.meta.url);
const opened: Database.Database[] = [];

function walDb(file: string): Database.Database {
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('wal_autocheckpoint = 0');
  db.exec('CREATE TABLE IF NOT EXISTS invoices (id TEXT PRIMARY KEY, number TEXT, total INTEGER)');
  db.exec('CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, invoiceId TEXT, amount INTEGER)');
  opened.push(db);
  (globalThis as any).__integrityDb = db;
  return db;
}
const count = (file: string, table: string) => {
  const d = new Database(file, { readonly: true });
  const n = (d.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n;
  const ic = d.pragma('integrity_check', { simple: true });
  d.close();
  return { n, ic };
};

afterEach(() => {
  while (opened.length) {
    const d = opened.pop()!;
    if (d.open) d.close();
  }
});

describe('Mission 06 — sauvegarde et restauration en mode WAL', () => {
  it('createVerifiedBackup contient les transactions restées dans le WAL et se restaure à l’identique', async () => {
    const dir = makeWorkDir('sauvegarde');
    const file = path.join(dir, 'database.sqlite');
    const db = walDb(file);
    const ins = db.prepare('INSERT INTO invoices (id, number, total) VALUES (?, ?, ?)');
    db.transaction(() => { for (let i = 0; i < 1000; i++) ins.run(`r${i}`, `FAC-${i}`, 1000); })();
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.transaction(() => { for (let i = 1000; i < 1500; i++) ins.run(`r${i}`, `FAC-${i}`, 1000); })();
    // Preuve du défaut corrigé : la simple copie du fichier perd les 500 transactions du WAL
    fs.copyFileSync(file, path.join(dir, 'copie-fichier.sqlite'));
    expect(count(path.join(dir, 'copie-fichier.sqlite'), 'invoices').n).toBe(1000);

    const { createVerifiedBackup } = await import('@/lib/backup');
    const backup = await createVerifiedBackup(path.join(dir, 'backups'), 'test');
    expect(count(backup, 'invoices')).toEqual({ n: 1500, ic: 'ok' });
    expect(fs.readdirSync(path.join(dir, 'backups')).some((f) => f.endsWith('.partial'))).toBe(false);

    const restored = path.join(dir, 'restauration', 'database.sqlite');
    fs.mkdirSync(path.dirname(restored), { recursive: true });
    fs.copyFileSync(backup, restored);
    const sum = (f: string) => {
      const d = new Database(f, { readonly: true });
      const r = d.prepare('SELECT COUNT(*) n, SUM(total) s, GROUP_CONCAT(id) ids FROM (SELECT * FROM invoices ORDER BY id)').get();
      d.close();
      return r;
    };
    expect(sum(restored)).toEqual(db.prepare('SELECT COUNT(*) n, SUM(total) s, GROUP_CONCAT(id) ids FROM (SELECT * FROM invoices ORDER BY id)').get());
  });

  it('arrêt brutal d’un processus écrivain : la sauvegarde contient ses transactions validées', async () => {
    const dir = makeWorkDir('arret-brutal');
    const file = path.join(dir, 'database.sqlite');
    walDb(file).close();
    const script = `
      const Database = require(${JSON.stringify(require.resolve('better-sqlite3'))});
      const db = new Database(${JSON.stringify(file)});
      db.pragma('journal_mode = WAL'); db.pragma('wal_autocheckpoint = 0');
      const ins = db.prepare('INSERT INTO payments (id, invoiceId, amount) VALUES (?, ?, ?)');
      db.transaction(() => { for (let i = 0; i < 300; i++) ins.run('p' + i, 'r' + i, 2500); })();
      process.kill(process.pid, 'SIGKILL');`;
    spawnSync(process.execPath, ['-e', script], { stdio: 'ignore' });
    const live = walDb(file); // réouverture (comme le serveur au redémarrage) : le WAL est rejoué
    expect((live.prepare('SELECT COUNT(*) n FROM payments').get() as { n: number }).n).toBe(300);
    const { createVerifiedBackup } = await import('@/lib/backup');
    const backup = await createVerifiedBackup(path.join(dir, 'backups'), 'apres_arret');
    expect(count(backup, 'payments')).toEqual({ n: 300, ic: 'ok' });
  });

  it('rotation : conserve les sauvegardes les plus récentes d’après la date du NOM, pas la date du fichier', async () => {
    const dir = makeWorkDir('rotation');
    const { pruneBackups } = await import('@/lib/backup');
    const names: string[] = [];
    for (let d = 1; d <= 10; d++) {
      const name = `backup_daily_2026-11-${String(d).padStart(2, '0')}T08-00-00-000Z.sqlite`;
      names.push(name);
      const p = path.join(dir, name);
      fs.writeFileSync(p, 'x');
      // Dates de fichier inversées (copie qui conserve l'horodatage d'origine)
      const t = new Date(Date.UTC(2026, 0, 30 - d));
      fs.utimesSync(p, t, t);
    }
    fs.writeFileSync(path.join(dir, 'backup_2026-11-01.sqlite'), 'ancienne sauvegarde Electron');
    pruneBackups(dir, 7);
    const left = fs.readdirSync(dir).filter((f) => f.startsWith('backup_daily_')).sort();
    expect(left).toEqual(names.slice(3).sort());
    expect(fs.existsSync(path.join(dir, 'backup_2026-11-01.sqlite'))).toBe(true); // fichiers d'un autre format jamais touchés
  });

  it('runDailyBackupIfNeeded : une seule sauvegarde par jour, rotation après succès uniquement', async () => {
    const dir = makeWorkDir('quotidienne');
    const db = walDb(path.join(dir, 'database.sqlite'));
    db.prepare("INSERT INTO invoices (id, number, total) VALUES ('x1', 'FAC-1', 10)").run();
    const { runDailyBackupIfNeeded } = await import('@/lib/backup');
    const first = await runDailyBackupIfNeeded({ dir: path.join(dir, 'backups') });
    const second = await runDailyBackupIfNeeded({ dir: path.join(dir, 'backups') });
    expect(first.status).toBe('created');
    expect(second.status).toBe('skipped');
    expect(fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.startsWith('backup_daily_'))).toHaveLength(1);
  });

  it('sauvegarde pré-migration : contient aussi les transactions du WAL', async () => {
    const dir = makeWorkDir('pre-migration');
    const file = path.join(dir, 'database.sqlite');
    const db = new Database(file);
    opened.push(db);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    const { runMigrations, ALL_MIGRATIONS } = await import('@/lib/db/migrations');
    runMigrations(db);
    const last = Math.max(...ALL_MIGRATIONS.map((m) => m.version));
    db.pragma('wal_autocheckpoint = 0');
    db.exec('CREATE TABLE sonde (id INTEGER PRIMARY KEY, v TEXT)');
    db.pragma('wal_checkpoint(TRUNCATE)');
    const ins = db.prepare('INSERT INTO sonde (v) VALUES (?)');
    db.transaction(() => { for (let i = 0; i < 250; i++) ins.run('wal-' + i); })();
    db.pragma(`user_version = ${last - 1}`);
    runMigrations(db, file);
    const backups = fs.readdirSync(path.join(dir, 'backups')).filter((f) => f.includes(`pre-mig-v${last}`));
    expect(backups).toHaveLength(1);
    expect(count(path.join(dir, 'backups', backups[0]), 'sonde')).toEqual({ n: 250, ic: 'ok' });
  });
});

describe('Mission 06 — arrêt propre du serveur Next (processus utilitaire)', () => {
  const server = require('../../../main/server.js');
  const log = () => {};

  it('demande d’arrêt acceptée : point de contrôle côté serveur puis sortie, sans arrêt forcé', async () => {
    const child = Object.assign(new EventEmitter(), {
      killed: false,
      messages: [] as unknown[],
      postMessage(m: unknown) { this.messages.push(m); setTimeout(() => child.emit('exit', 0), 20); },
      kill() { this.killed = true; },
    });
    const result = await server.shutdownNextServer(log, { child, timeoutMs: 1000 });
    expect(result).toBe('graceful');
    expect(child.messages).toEqual([{ type: 'facturier:shutdown' }]);
    expect(child.killed).toBe(false);
  });

  it('serveur muet : arrêt forcé seulement après le délai', async () => {
    const child = Object.assign(new EventEmitter(), {
      killed: false,
      postMessage() {},
      kill() { this.killed = true; setTimeout(() => child.emit('exit', 1), 5); },
    });
    const t0 = Date.now();
    const result = await server.shutdownNextServer(log, { child, timeoutMs: 200 });
    expect(result).toBe('forced');
    expect(child.killed).toBe(true);
    expect(Date.now() - t0).toBeGreaterThanOrEqual(190);
  });
});
