/**
 * Mission 06 — la synchronisation ne détruit, ne renumérote ni ne fait reculer aucune donnée
 * comptable (VRAI CloudSyncService, cloud simulé, bases temporaires).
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

const T = 'aaaaaaaa-0000-4000-a000-000000000007';
const U = { id: 'b0000000-0000-4000-8000-000000000007', email: 'admin@test.local' };
const CLIENT = 'c2000000-0000-4000-8000-000000000001';

async function sync(db: Database.Database, cloud: FakeCloud) {
  (globalThis as any).__integrityDb = db;
  (globalThis as any).__integrityCloud = cloud;
  const svc = await import('@/lib/sync/CloudSyncService');
  svc.resetCloudSyncLockForTests();
  return svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
}

describe('Mission 06 — synchronisation non destructive', () => {
  let C: Database.Database;
  let cloud: FakeCloud;

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } }));
    cloud = new FakeCloud(T, U);
    C = await createInstallation(makeWorkDir('non-destructif'), 'installation-C', T, U.id);
    C.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, 'Client', 'active', '2026-11-01', ?, ?)`).run(CLIENT, U.id, T);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    C?.close();
  });

  it('factures à total 0 et numéro « FAC-066…/2026 » conservées ; séquence et audit intacts', async () => {
    addInvoice(C, { id: 'c6600000-0000-4000-8000-000000000066', number: 'FAC-066/PA/2026', tenantId: T, clientId: CLIENT, total: 50000, adminId: U.id });
    addInvoice(C, { id: 'c1010000-0000-4000-8000-000000000101', number: 'FAC-0101/PA/2026', tenantId: T, clientId: CLIENT, total: 0, adminId: U.id, withPayment: false });
    addInvoice(C, { id: 'c1020000-0000-4000-8000-000000000102', number: 'FAC-0102/PA/2026', tenantId: T, clientId: CLIENT, total: 75000, adminId: U.id });
    C.prepare("INSERT OR REPLACE INTO sequences (name, current_value, last_year) VALUES ('invoice', 120, 2026)").run();
    const before = snapshot(C);
    await sync(C, cloud);
    await sync(C, cloud);
    const after = snapshot(C);
    expect(after.numeros).toEqual(before.numeros);
    expect(after.factures).toEqual(before.factures);
    expect(after.paiements).toEqual(before.paiements);
    expect(after.livre).toEqual(before.livre);
    expect(after.audit).toBeGreaterThanOrEqual(before.audit);
    expect(after.sequenceFacture).toBe(120);
    // Les trois factures sont bien envoyées au cloud (aucune exclusion arbitraire)
    expect(cloud.rows('invoices').map((r) => r.number).sort()).toEqual(['FAC-0101/PA/2026', 'FAC-0102/PA/2026', 'FAC-066/PA/2026']);
  });

  it('une facture distante à total 0 est importée, jamais supprimée du cloud', async () => {
    cloud.rows('invoices').push({ id: 'd0000000-0000-4000-8000-000000000001', tenant_id: T, number: 'FAC-0200/PA/2026', client_id: CLIENT, client_name: 'Client', date: '2026-11-18', total: 0, status: 'PAID', updated_at: '2026-11-18T08:00:00.000Z', server_updated_at: '2026-11-18T08:00:00.000Z' });
    await sync(C, cloud);
    await sync(C, cloud);
    expect(!!C.prepare("SELECT 1 FROM invoices WHERE id = 'd0000000-0000-4000-8000-000000000001'").get()).toBe(true);
    expect(cloud.rows('invoices').some((r) => r.id === 'd0000000-0000-4000-8000-000000000001')).toBe(true);
    expect(cloud.calls.filter((c) => c.op === 'delete')).toEqual([]);
  });

  it('état hérité « canonique + suffixé » : la vente suffixée, son paiement et son écriture sont conservés', async () => {
    addInvoice(C, { id: 'a5000000-0000-4000-8000-000000000001', number: 'FAC-0100/PA/2026', tenantId: T, clientId: CLIENT, total: 118000, adminId: U.id });
    addInvoice(C, { id: 'b5000000-0000-4000-8000-000000000002', number: 'FAC-0100/PA/2026-B500', tenantId: T, clientId: CLIENT, total: 236000, adminId: U.id });
    const before = snapshot(C);
    await sync(C, cloud);
    await sync(C, cloud);
    const after = snapshot(C);
    expect(after.numeros).toEqual(before.numeros);
    expect(after.paiements).toEqual(before.paiements);
    expect(after.livre).toEqual(before.livre);
    expect(!!C.prepare("SELECT 1 FROM payments WHERE invoiceId = 'b5000000-0000-4000-8000-000000000002'").get()).toBe(true);
  });

  it('une tombstone héritée visant un document comptable est bloquée : aucune suppression distante, conflit tracé', async () => {
    addInvoice(C, { id: 'e7000000-0000-4000-8000-000000000001', number: 'FAC-0300/PA/2026', tenantId: T, clientId: CLIENT, total: 10000, adminId: U.id });
    await sync(C, cloud);
    C.prepare("INSERT INTO sync_tombstones (table_name, record_id) VALUES ('invoices', 'e7000000-0000-4000-8000-000000000001')").run();
    const report = await sync(C, cloud);
    expect(cloud.rows('invoices').some((r) => r.id === 'e7000000-0000-4000-8000-000000000001')).toBe(true);
    expect(cloud.calls.filter((c) => c.op === 'delete' && c.table === 'invoices')).toEqual([]);
    const conflict = C.prepare("SELECT kind FROM sync_conflicts WHERE table_name = 'invoices' AND record_id = 'e7000000-0000-4000-8000-000000000001'").get() as { kind: string } | undefined;
    expect(conflict?.kind).toBe('tombstone_blocked');
    expect((report as any).conflicts).toBeGreaterThan(0);
  });
});
