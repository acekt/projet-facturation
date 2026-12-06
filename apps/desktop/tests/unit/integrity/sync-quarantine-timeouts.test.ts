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
    // Quarantaine récente, enregistrée après la dernière modification des lignes (P3 : sinon elles repartent).
    const fail = D.prepare(`INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at) VALUES ('clients', ?, 'échec simulé', 5, strftime('%Y-%m-%dT%H:%M:%fZ','now'))`);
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

  describe('P3 — quarantaine : une tentative par synchronisation, levée après modification ou délai', () => {
    const ins = (id: string, name: string) =>
      D.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, ?, 'active', '2026-11-01', ?, ?)`).run(id, name, U.id, T);
    const iso = (msAgo: number) => new Date(Date.now() - msAgo).toISOString();
    const HOUR = 3_600_000;
    const quarantine = (id: string, updatedMsAgo: number, lastAttemptMsAgo: number) => {
      D.prepare('UPDATE clients SET updated_at = ? WHERE id = ?').run(iso(updatedMsAgo), id);
      D.prepare(`INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at) VALUES ('clients', ?, 'refus simulé', 5, ?)`).run(id, iso(lastAttemptMsAgo));
    };
    const sync = async () => {
      const svc = await import('@/lib/sync/CloudSyncService');
      svc.resetCloudSyncLockForTests();
      return svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
    };
    const inCloud = (id: string) => cloud.rows('clients').some((r) => r.id === id);
    const attempts = (id: string) => (D.prepare("SELECT attempts FROM sync_failures WHERE table_name = 'clients' AND record_id = ?").get(id) as { attempts: number } | undefined)?.attempts;

    it('lot complet de 200 lignes refusées : une seule tentative par ligne dans la synchronisation, les lignes saines partent', async () => {
      const refused = Array.from({ length: 200 }, (_, i) => `f0000000-0000-4000-8000-${String(i).padStart(12, '0')}`);
      D.transaction(() => {
        refused.forEach((id, i) => ins(id, `Refusé ${i}`));
        for (let i = 0; i < 5; i++) ins(`f1000000-0000-4000-8000-${String(i).padStart(12, '0')}`, `Sain ${i}`);
      })();
      cloud.rejectUpsert = (table, row) => table === 'clients' && String(row.name).startsWith('Refusé');
      await sync();
      const counts = D.prepare("SELECT MIN(attempts) mn, MAX(attempts) mx, COUNT(*) n FROM sync_failures WHERE table_name = 'clients'").get() as { mn: number; mx: number; n: number };
      expect(counts).toEqual({ mn: 1, mx: 1, n: 200 });
      expect(cloud.rows('clients').filter((r) => String(r.name).startsWith('Sain'))).toHaveLength(5);
      // Les lignes refusées restent « à envoyer » : rien n'est perdu.
      const pending = D.prepare("SELECT COUNT(*) n FROM clients WHERE name LIKE 'Refusé%' AND (synced_at IS NULL OR updated_at > synced_at)").get() as { n: number };
      expect(pending.n).toBe(200);
    });

    it('quarantaine récente, ligne inchangée depuis le dernier échec : non envoyée', async () => {
      const id = 'f2000000-0000-4000-8000-000000000001';
      ins(id, 'En quarantaine');
      quarantine(id, 2 * HOUR, 1 * HOUR);
      await sync();
      expect(inCloud(id)).toBe(false);
      expect(attempts(id)).toBe(5);
    });

    it('ligne modifiée après son dernier échec : renvoyée, quarantaine effacée', async () => {
      const id = 'f2000000-0000-4000-8000-000000000002';
      ins(id, 'Corrigée après refus');
      quarantine(id, HOUR / 2, 1 * HOUR);
      await sync();
      expect(inCloud(id)).toBe(true);
      expect(attempts(id)).toBeUndefined();
    });

    it("dernier échec de plus de 24 h : nouvelle tentative (par exemple avec la session d'un autre utilisateur)", async () => {
      const id = 'f2000000-0000-4000-8000-000000000003';
      ins(id, 'Refusée hier');
      quarantine(id, 26 * HOUR, 25 * HOUR);
      await sync();
      expect(inCloud(id)).toBe(true);
      expect(attempts(id)).toBeUndefined();
    });

    it('nouvelle tentative encore refusée : la ligne retourne en quarantaine pour 24 h', async () => {
      const id = 'f2000000-0000-4000-8000-000000000004';
      ins(id, 'Toujours refusée');
      quarantine(id, 26 * HOUR, 25 * HOUR);
      cloud.rejectUpsert = (_t, row) => row.id === id;
      await sync();
      expect(attempts(id)).toBe(6);
      const callsBefore = cloud.calls.filter((c) => c.op === 'upsert' && c.table === 'clients').length;
      await sync();
      expect(cloud.calls.filter((c) => c.op === 'upsert' && c.table === 'clients').length).toBe(callsBefore);
      expect(inCloud(id)).toBe(false);
    });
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
