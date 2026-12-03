/**
 * Mission 06 (P1-4) — quarantaine sans famine, délais maximaux par requête et plafond global
 * (VRAI CloudSyncService, cloud simulé, bases temporaires).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type Database from 'better-sqlite3';
import { FakeCloud, createInstallation, makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__integrityDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => (globalThis as any).__integrityCloud.client() }));
vi.mock('@/lib/sync/cloudMembers', () => ({ processPendingMembers: async () => ({ errors: [] }) }));
vi.mock('@/lib/sync/TelemetryReporter', () => ({ sendSyncTelemetry: async () => {} }));

const T = 'aaaaaaaa-0000-4000-a000-000000000008';
const U = { id: 'b0000000-0000-4000-8000-000000000008', email: 'admin@test.local' };

describe('Mission 06 — quarantaine et délais maximaux', () => {
  let D: Database.Database;
  let cloud: FakeCloud;

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } }));
    cloud = new FakeCloud(T, U);
    D = await createInstallation(makeWorkDir('quarantaine'), 'installation-D', T, U.id);
    (globalThis as any).__integrityDb = D;
    (globalThis as any).__integrityCloud = cloud;
  });

  afterEach(async () => {
    const svc = await import('@/lib/sync/CloudSyncService');
    svc.setSyncTimeoutsForTests(null);
    svc.resetCloudSyncLockForTests();
    cloud.releaseAll();
    vi.unstubAllGlobals();
    D?.close();
  });

  it('250 lignes en quarantaine placées avant 10 lignes saines : les 10 saines partent', async () => {
    const ins = D.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, ?, 'active', '2026-11-01', ?, ?)`);
    const fail = D.prepare(`INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at) VALUES ('clients', ?, 'échec simulé', 5, '2026-11-18')`);
    D.transaction(() => {
      for (let i = 0; i < 250; i++) {
        const id = `d0000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        ins.run(id, `Client en quarantaine ${i}`, U.id, T);
        fail.run(id);
      }
      for (let i = 0; i < 10; i++) ins.run(`d1000000-0000-4000-8000-${String(i).padStart(12, '0')}`, `Client sain ${i}`, U.id, T);
    })();
    const svc = await import('@/lib/sync/CloudSyncService');
    svc.resetCloudSyncLockForTests();
    await svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
    expect(cloud.rows('clients').filter((r) => String(r.name).startsWith('Client sain'))).toHaveLength(10);
    expect(cloud.rows('clients').some((r) => String(r.name).startsWith('Client en quarantaine'))).toBe(false);
    const pending = D.prepare("SELECT COUNT(*) n FROM clients WHERE name LIKE 'Client sain%' AND (synced_at IS NULL OR updated_at > synced_at)").get() as { n: number };
    expect(pending.n).toBe(0);
  });

  it('upsert figé : chaque requête est abandonnée après le délai, la synchro se termine et libère le verrou', async () => {
    D.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('e0000000-0000-4000-8000-000000000001', 'Client', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    const svc = await import('@/lib/sync/CloudSyncService');
    svc.setSyncTimeoutsForTests({ requestMs: 150, totalMs: 20_000 });
    svc.resetCloudSyncLockForTests();
    cloud.hang.add('upsert');
    const t0 = Date.now();
    const report = await svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
    const elapsed = Date.now() - t0;
    expect(elapsed).toBeLessThan(10_000);
    expect(report.errors.some((e) => /délai/i.test(e))).toBe(true);
    expect(svc.getCloudSyncLockState().isSyncRunning).toBe(false);
    // La ligne non envoyée reste « à envoyer » : reprise au cycle suivant, sans perte
    cloud.hang.clear();
    await svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
    expect(cloud.rows('clients').some((r) => r.id === 'e0000000-0000-4000-8000-000000000001')).toBe(true);
  });

  it('plafond global : plus aucune requête n’est lancée après l’échéance', async () => {
    const svc = await import('@/lib/sync/CloudSyncService');
    svc.setSyncTimeoutsForTests({ requestMs: 200, totalMs: 150 });
    svc.resetCloudSyncLockForTests();
    // Seuls les envois sont figés : ils sont abandonnés à 200 ms, après l'échéance globale
    // de 150 ms ; les étapes suivantes (enfants, tombstones, pull) ne lancent plus de requête.
    cloud.hang.add('upsert');
    D.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('e1000000-0000-4000-8000-000000000001', 'Client', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    const selectsBefore = cloud.calls.filter((c) => c.op === 'select' && c.table === 'invoices').length;
    const t0 = Date.now();
    const report = await svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
    expect(Date.now() - t0).toBeLessThan(8_000);
    expect(report.errors.some((e) => /délai global/i.test(e))).toBe(true);
    expect(cloud.calls.filter((c) => c.op === 'select' && c.table === 'invoices').length).toBe(selectsBefore);
    expect(svc.getCloudSyncLockState().isSyncRunning).toBe(false);
  });
});
