/**
 * Mission 06 — TEST CENTRAL : deux installations hors ligne du même tenant émettent le même
 * numéro de facture. Exécute le VRAI CloudSyncService (aucune réimplémentation) contre un
 * cloud simulé, sur des bases SQLite temporaires.
 *
 * Invariants : aucune vente, ligne, paiement, écriture ou trace d'audit supprimé ; aucun
 * numéro réécrit ; séquences monotones ; conflit enregistré et visible ; reprise possible
 * après arbitrage ; synchronisations répétées idempotentes ; isolation tenant.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type Database from 'better-sqlite3';
import { FakeCloud, createInstallation, addInvoice, snapshot, makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__integrityDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => (globalThis as any).__integrityCloud.client() }));
vi.mock('@/lib/sync/cloudMembers', () => ({ processPendingMembers: async () => ({ errors: [] }) }));
vi.mock('@/lib/sync/TelemetryReporter', () => ({ sendSyncTelemetry: async () => {} }));

const T = 'aaaaaaaa-0000-4000-a000-000000000006';
const U = { id: 'b0000000-0000-4000-8000-000000000006', email: 'admin@test.local' };
const CLIENT = 'c1000000-0000-4000-8000-000000000001';
const IA = 'a1000000-0000-4000-8000-000000000001';
const IB = 'b2000000-0000-4000-8000-000000000002';
const NUM = 'FAC-0100/PA/2026';
const ACCOUNTING = ['invoices', 'invoice_items', 'payments', 'credit_notes', 'credit_note_items', 'quotes', 'quote_items', 'audit_logs'];

async function sync(db: Database.Database, cloud: FakeCloud) {
  (globalThis as any).__integrityDb = db;
  (globalThis as any).__integrityCloud = cloud;
  const svc = await import('@/lib/sync/CloudSyncService');
  svc.resetCloudSyncLockForTests();
  return svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
}

const has = (db: Database.Database, sql: string, ...p: unknown[]) => !!db.prepare(sql).get(...p);
const openConflicts = (db: Database.Database) =>
  db.prepare("SELECT table_name, record_id, kind, number FROM sync_conflicts WHERE resolved_at IS NULL ORDER BY table_name, record_id").all() as Array<{ table_name: string; record_id: string; kind: string; number: string | null }>;

describe('Mission 06 — deux installations hors ligne, même numéro (CloudSyncService réel)', () => {
  let A: Database.Database;
  let B: Database.Database;
  let cloud: FakeCloud;

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } }));
    const dir = makeWorkDir('deux-installations');
    cloud = new FakeCloud(T, U);
    A = await createInstallation(dir, 'installation-A', T, U.id);
    B = await createInstallation(dir, 'installation-B', T, U.id);
    A.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, 'Client commun', 'active', '2026-11-01', ?, ?)`).run(CLIENT, U.id, T);
    await sync(A, cloud);
    await sync(B, cloud);
    expect(has(B, 'SELECT 1 FROM clients WHERE id = ?', CLIENT)).toBe(true);
    // Hors ligne : chaque poste émet sa propre FAC-0100 (vente, ligne, paiement, écriture, audit)
    addInvoice(A, { id: IA, number: NUM, tenantId: T, clientId: CLIENT, total: 118000, adminId: U.id });
    addInvoice(B, { id: IB, number: NUM, tenantId: T, clientId: CLIENT, total: 236000, adminId: U.id });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    A?.close();
    B?.close();
  });

  function assertNothingLost(seqA: number | null, seqB: number | null) {
    for (const [db, id] of [[A, IA], [B, IB]] as const) {
      expect(has(db, 'SELECT 1 FROM invoices WHERE id = ? AND number = ?', id, NUM)).toBe(true);
      expect(has(db, 'SELECT 1 FROM invoice_items WHERE invoiceId = ?', id)).toBe(true);
      expect(has(db, 'SELECT 1 FROM payments WHERE invoiceId = ?', id)).toBe(true);
      expect(has(db, 'SELECT 1 FROM ledger_entries WHERE linkedInvoiceId = ?', id)).toBe(true);
      expect(has(db, 'SELECT 1 FROM audit_logs WHERE entityId = ?', id)).toBe(true);
    }
    expect(snapshot(A).sequenceFacture ?? 0).toBeGreaterThanOrEqual(seqA ?? 0);
    expect(snapshot(B).sequenceFacture ?? 0).toBeGreaterThanOrEqual(seqB ?? 0);
    const remoteDeletes = cloud.calls.filter((c) => c.op === 'delete' && ACCOUNTING.includes(c.table));
    expect(remoteDeletes).toEqual([]);
  }

  it('ordre A, B, B, A, A, B : aucune perte, aucun renommage, conflit visible, idempotent', async () => {
    const seqA = snapshot(A).sequenceFacture;
    const seqB = snapshot(B).sequenceFacture;
    const reports = [];
    for (const inst of [A, B, B, A, A, B]) {
      reports.push(await sync(inst, cloud));
      assertNothingLost(seqA, seqB);
    }
    // La vente de A est dans le cloud ; celle de B y est retenue (conflit), jamais renommée ni supprimée
    expect(cloud.rows('invoices').filter((r) => r.id === IA)).toHaveLength(1);
    expect(cloud.rows('invoices').some((r) => r.id === IB)).toBe(false);
    expect(cloud.rows('invoices').every((r) => !String(r.number).match(/-[0-9A-F]{4}$/i))).toBe(true);
    // Les enfants d'un document retenu ne partent pas seuls (pas d'orphelins cloud)
    expect(cloud.rows('payments').some((r) => r.invoice_id === IB)).toBe(false);
    // Conflits enregistrés : envoi retenu sur B, import refusé sur B (numéro local déjà pris)
    const conflictsB = openConflicts(B);
    expect(conflictsB).toEqual(expect.arrayContaining([
      expect.objectContaining({ table_name: 'invoices', record_id: IB, kind: 'push_number_collision', number: NUM }),
      expect.objectContaining({ table_name: 'invoices', record_id: IA, kind: 'pull_number_collision', number: NUM }),
    ]));
    expect((reports[reports.length - 1] as any).conflicts).toBeGreaterThan(0);
    // Idempotence : la répétition ne duplique ni les documents cloud ni les conflits
    const cloudCount = cloud.rows('invoices').length;
    const conflictCount = conflictsB.length;
    await sync(B, cloud);
    await sync(A, cloud);
    expect(cloud.rows('invoices')).toHaveLength(cloudCount);
    expect(openConflicts(B)).toHaveLength(conflictCount);
    assertNothingLost(seqA, seqB);
  });

  it('reprise après arbitrage humain : les deux ventes finissent sur les deux postes et dans le cloud', async () => {
    for (const inst of [A, B, A, B]) await sync(inst, cloud);
    const svc = await import('@/lib/sync/CloudSyncService');
    // Arbitrage simulé sur B : décision humaine tracée de renuméroter SA facture, puis levée des conflits
    (globalThis as any).__integrityDb = B;
    B.prepare("UPDATE invoices SET number = 'FAC-0101/PA/2026' WHERE id = ?").run(IB);
    svc.markSyncConflictResolved('invoices', IB, 'push_number_collision');
    svc.markSyncConflictResolved('invoices', IA, 'pull_number_collision');
    await sync(B, cloud);
    await sync(A, cloud);
    await sync(B, cloud);
    expect(cloud.rows('invoices').map((r) => r.id).sort()).toEqual([IA, IB].sort());
    expect(cloud.rows('payments').map((r) => r.invoice_id).sort()).toEqual([IA, IB].sort());
    for (const db of [A, B]) {
      expect(has(db, 'SELECT 1 FROM invoices WHERE id = ?', IA)).toBe(true);
      expect(has(db, 'SELECT 1 FROM invoices WHERE id = ?', IB)).toBe(true);
      expect(has(db, 'SELECT 1 FROM payments WHERE invoiceId = ?', IA)).toBe(true);
      expect(has(db, 'SELECT 1 FROM payments WHERE invoiceId = ?', IB)).toBe(true);
    }
    expect(openConflicts(A)).toEqual([]);
    expect(openConflicts(B)).toEqual([]);
  });

  it('isolation tenant : un document d’un autre tenant présent dans le cloud n’est jamais tiré ni supprimé', async () => {
    const OTHER = 'aaaaaaaa-0000-4000-a000-0000000000ff';
    cloud.rows('invoices').push({ id: 'ffff0000-0000-4000-8000-000000000001', tenant_id: OTHER, number: NUM, total: 1, server_updated_at: '2026-11-18T11:00:00.000Z' });
    for (const inst of [A, B, A]) await sync(inst, cloud);
    expect(has(A, "SELECT 1 FROM invoices WHERE id = 'ffff0000-0000-4000-8000-000000000001'")).toBe(false);
    expect(cloud.rows('invoices').some((r) => r.tenant_id === OTHER)).toBe(true);
  });
});
