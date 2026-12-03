/**
 * OUTIL D'AUDIT — Mission 08, lot 0. Contrôles du harnais lui-même (pas encore un audit du produit).
 *
 * Objectif : prouver que le harnais
 *  - travaille sur une base temporaire migrée par le VRAI code, jamais sur la base réelle ;
 *  - signe de vraies sessions et que les Server Actions les reconnaissent ;
 *  - exerce réellement le code (contrôles positifs) ;
 *  - coupe le réseau et consigne toute tentative ;
 *  - laisse intacts `apps/desktop/data/database.sqlite` et `apps/desktop/data/backups`.
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import db from '@/lib/db';
import { getSession } from '@/lib/api/auth';
import { ALL_MIGRATIONS } from '@/lib/db/migrations';
import { getClients, createClient } from '@/app/actions/client.actions';
import { AUDIT_MARKER, snapshotRealData } from '../harness/setup';
import { ACTORS, MARKER_B, TENANT_A, actAs, harness, recordEvidence, seedBaseline } from '../harness/fixtures';

const LOT = 'lot-0';

describe('Lot 0 — harnais d’audit de la mission 08', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  afterAll(() => {
    const h = harness();
    recordEvidence(LOT, 'fetch-calls', h.fetchCalls);
  });

  it('H0.1 utilise une base temporaire, migrée par le vrai code, hors de apps/desktop/data', () => {
    const h = harness();
    const latest = Math.max(...ALL_MIGRATIONS.map((m) => m.version));
    const facts = {
      dbPath: h.dbPath,
      dbName: db.name,
      markerPresent: fs.existsSync(path.join(h.auditDir, AUDIT_MARKER)),
      userVersion: Number(db.pragma('user_version', { simple: true })),
      latestMigration: latest,
      journalMode: String(db.pragma('journal_mode', { simple: true })),
      syncConflictsTable: Boolean(db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='sync_conflicts'`).get()),
    };
    recordEvidence(LOT, 'H0.1', facts);

    expect(path.resolve(db.name)).toBe(path.resolve(h.dbPath));
    expect(path.resolve(db.name).toLowerCase().startsWith(h.realDataDir.toLowerCase())).toBe(false);
    expect(facts.markerPresent).toBe(true);
    expect(facts.userVersion).toBe(latest);
    expect(facts.journalMode).toBe('wal');
    expect(facts.syncConflictsTable).toBe(true);
  });

  it('H0.2 charge le jeu de données synthétique de référence', () => {
    const count = (sql: string) => (db.prepare(sql).get() as { c: number }).c;
    const facts = {
      users: count('SELECT COUNT(*) AS c FROM users'),
      clients: count('SELECT COUNT(*) AS c FROM clients'),
      settings: count('SELECT COUNT(*) AS c FROM settings'),
      ledger: count('SELECT COUNT(*) AS c FROM ledger_entries'),
    };
    recordEvidence(LOT, 'H0.2', facts);
    expect(facts).toEqual({ users: 4, clients: 2, settings: 1, ledger: 2 });
  });

  it('H0.3 signe une vraie session que getSession reconnaît', async () => {
    await actAs(ACTORS.adminA);
    const session = await getSession();
    recordEvidence(LOT, 'H0.3', { userId: session?.userId, role: session?.role, tenantId: session?.tenantId });
    expect(session?.userId).toBe(ACTORS.adminA.id);
    expect(session?.role).toBe('admin');
    expect(session?.tenantId).toBe(TENANT_A);
  });

  it('H0.4 contrôle positif : getClients renvoie les clients de l’organisation de la session', async () => {
    await actAs(ACTORS.adminA);
    const a = await getClients();
    await actAs(ACTORS.adminB);
    const b = await getClients();
    const names = (r: Awaited<ReturnType<typeof getClients>>) => (r.success ? r.data.map((c) => c.name) : [`ERREUR: ${r.error}`]);
    recordEvidence(LOT, 'H0.4', { adminA: names(a), adminB: names(b) });

    expect(names(a)).toEqual(['Client A1 (fictif)']);
    expect(names(b)).toEqual([`Client B1 ${MARKER_B}`]);
  });

  it('H0.5 contrôle négatif : sans session, getClients refuse', async () => {
    await actAs(null);
    const r = await getClients();
    recordEvidence(LOT, 'H0.5', r);
    expect(r.success).toBe(false);
  });

  it('H0.6 contrôle d’écriture : createClient par un user écrit dans son organisation et trace l’audit', async () => {
    await actAs(ACTORS.userA);
    const r = await createClient({ name: 'Client A2 (fictif, harnais)', email: 'client-a2@audit08.test', phone: '+241 00 00 00 03' });
    const row = r.success
      ? (db.prepare('SELECT tenant_id, created_by, deletedAt FROM clients WHERE id = ?').get(r.data.id) as { tenant_id: string; created_by: string; deletedAt: string | null })
      : null;
    const audit = r.success
      ? (db.prepare(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ? AND tenant_id = ?`).get(r.data.id, TENANT_A) as { c: number } | undefined)
      : undefined;
    recordEvidence(LOT, 'H0.6', { success: r.success, error: r.success ? null : r.error, row, auditRows: audit?.c ?? null });

    expect(r.success).toBe(true);
    expect(row?.tenant_id).toBe(TENANT_A);
    expect(row?.created_by).toBe(ACTORS.userA.id);
    expect(row?.deletedAt).toBeNull();
    expect(audit?.c).toBe(1);
  });

  it('H0.7 coupe le réseau et consigne la tentative', async () => {
    const before = harness().fetchCalls.length;
    await expect(fetch('https://audit08.invalid/sonde')).rejects.toThrow(/réseau coupé/);
    expect(harness().fetchCalls.length).toBe(before + 1);
  });

  it('H0.8 laisse intacts la base réelle et ses sauvegardes', () => {
    const h = harness();
    const after = snapshotRealData(h.realDataDir);
    recordEvidence(LOT, 'H0.8', { before: h.realDataBefore, after });
    expect(after).toEqual(h.realDataBefore);
  });
});
