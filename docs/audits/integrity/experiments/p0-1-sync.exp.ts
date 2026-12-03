/**
 * EXPÉRIENCE DE PREFLIGHT — Mission 06, P0-1 et P1-4.
 * Exécute le VRAI `syncWithCloud` (apps/desktop/lib/sync/CloudSyncService.ts, tel qu'il est
 * dans l'arbre de travail) sur des installations SQLite TEMPORAIRES, contre un cloud SIMULÉ.
 * Les résultats sont des OBSERVATIONS du comportement actuel (aucune correction ici).
 */
import { describe, it, expect, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { FakeCloud, createInstallation, snapshot, addInvoice, workDir } from './harness';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__pfDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => (globalThis as any).__pfCloud.client() }));
vi.mock('@/lib/sync/cloudMembers', () => ({ processPendingMembers: async () => ({ errors: [] }) }));
vi.mock('@/lib/sync/TelemetryReporter', () => ({ sendSyncTelemetry: async () => {} }));

globalThis.fetch = (async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } })) as typeof fetch;

const results: Record<string, unknown> = { date: new Date().toISOString() };
const T = 'aaaaaaaa-0000-4000-a000-000000000006';
const U = { id: 'b0000000-0000-4000-8000-000000000006', email: 'admin@test.local' };

async function sync(db: any, cloud: FakeCloud) {
  (globalThis as any).__pfDb = db;
  (globalThis as any).__pfCloud = cloud;
  const svc = await import('@/lib/sync/CloudSyncService');
  svc.resetCloudSyncLockForTests();
  const r: any = await svc.syncWithCloud('jeton-preflight', { force: true });
  return { status: r.status, pushed: r.pushed, pulled: r.pulled, deleted: r.deleted, skipped: r.skipped, errors: (r.errors || []).slice(0, 4) };
}
const cloudView = (cloud: FakeCloud) => ({
  factures: cloud.rows('invoices').filter((r) => r.tenant_id === T).map((r) => `${r.number}#${String(r.id).slice(0, 4)}`).sort(),
  paiements: cloud.rows('payments').length,
  lignes: cloud.rows('invoice_items').length,
});
const invoicesOf = (db: any) => (db.prepare('SELECT id, number, total FROM invoices ORDER BY number').all() as any[]).map((r) => `${r.number}#${String(r.id).slice(0, 4)}`);

afterAll(() => {
  fs.writeFileSync(path.join(process.env.PREFLIGHT_DIR as string, 'results-p0-1-sync.json'), JSON.stringify(results, null, 2));
});

describe('Preflight 06 — P0-1 : synchronisation (code réel, cloud simulé)', () => {
  it('S1 — deux installations hors ligne émettent le même numéro de facture', async () => {
    const dir = workDir('s1-collision');
    const cloud = new FakeCloud(T, U);
    const A = await createInstallation(dir, 'installation-A', T, U.id);
    const B = await createInstallation(dir, 'installation-B', T, U.id);
    A.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('c1000000-0000-4000-8000-000000000001', 'Client commun', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    const init = [await sync(A, cloud), await sync(B, cloud)];
    const IA = 'a1000000-0000-4000-8000-000000000001';
    const IB = 'b2000000-0000-4000-8000-000000000002';
    addInvoice(A, { id: IA, number: 'FAC-0100/PA/2026', tenantId: T, clientId: 'c1000000-0000-4000-8000-000000000001', total: 118000, adminId: U.id });
    addInvoice(B, { id: IB, number: 'FAC-0100/PA/2026', tenantId: T, clientId: 'c1000000-0000-4000-8000-000000000001', total: 236000, adminId: U.id });
    const steps: unknown[] = [{ etape: 'avant reconnexion', A: snapshot(A), B: snapshot(B), facturesA: invoicesOf(A), facturesB: invoicesOf(B), cloud: cloudView(cloud) }];
    for (const [label, inst] of [['sync A #1', A], ['sync B #1', B], ['sync B #2', B], ['sync A #2', A], ['sync A #3', A], ['sync B #3', B]] as const) {
      const report = await sync(inst, cloud);
      steps.push({ etape: label, rapport: report, A: snapshot(A), B: snapshot(B), facturesA: invoicesOf(A), facturesB: invoicesOf(B), cloud: cloudView(cloud) });
    }
    const final = {
      venteA_presente_sur_A: !!A.prepare('SELECT 1 FROM invoices WHERE id = ?').get(IA),
      venteB_presente_sur_B: !!B.prepare('SELECT 1 FROM invoices WHERE id = ?').get(IB),
      venteA_dans_cloud: cloud.rows('invoices').some((r) => r.id === IA),
      venteB_dans_cloud: cloud.rows('invoices').some((r) => r.id === IB),
      paiementB_sur_B: !!B.prepare('SELECT 1 FROM payments WHERE invoiceId = ?').get(IB),
      ecritureB_sur_B: !!B.prepare('SELECT 1 FROM ledger_entries WHERE linkedInvoiceId = ?').get(IB),
      paiementA_sur_A: !!A.prepare('SELECT 1 FROM payments WHERE invoiceId = ?').get(IA),
      appelsDeleteCloud: cloud.calls.filter((c) => c.op === 'delete' && ['invoices', 'payments', 'invoice_items'].includes(c.table)).length,
    };
    results.S1 = { synchroInitiale: init, etapes: steps, final };
    console.log('[S1] final', JSON.stringify(final));
    A.close(); B.close();
    expect(steps.length).toBe(7);
  });

  it('S5 — état « canonique + suffixé » présent localement : chemin de dédoublonnage', async () => {
    // NB : la contrainte locale UNIQUE(invoices.number) empêche de créer deux « FAC-0100 » sur B.
    // On construit donc directement l'état visé par le dédoublonnage (document suffixé -XXXX,
    // tel que produit par pushRowFallback, coexistant avec le document canonique tiré du cloud).
    const dir = workDir('s5-sequence-locale');
    const cloud = new FakeCloud(T, U);
    const A = await createInstallation(dir, 'installation-A', T, U.id);
    const B = await createInstallation(dir, 'installation-B', T, U.id);
    A.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('c5000000-0000-4000-8000-000000000001', 'Client commun', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    const IA = 'a5000000-0000-4000-8000-000000000001';
    const IB = 'b5000000-0000-4000-8000-000000000002';
    addInvoice(A, { id: IA, number: 'FAC-0100/PA/2026', tenantId: T, clientId: 'c5000000-0000-4000-8000-000000000001', total: 118000, adminId: U.id });
    const init = [await sync(A, cloud), await sync(B, cloud)];
    const steps: unknown[] = [{ etape: 'B a tiré la facture de A', B: snapshot(B), facturesB: invoicesOf(B) }];
    addInvoice(B, { id: IB, number: 'FAC-0100/PA/2026-B500', tenantId: T, clientId: 'c5000000-0000-4000-8000-000000000001', total: 236000, adminId: U.id });
    steps.push({ etape: 'B possède sa vente suffixée FAC-0100/PA/2026-B500 (payée, écriture au livre)', B: snapshot(B), facturesB: invoicesOf(B) });
    for (const [label, inst] of [['sync B #1', B], ['sync B #2', B], ['sync A #1', A], ['sync B #3', B]] as const) {
      const report = await sync(inst, cloud);
      steps.push({ etape: label, rapport: report, A: snapshot(A), B: snapshot(B), facturesA: invoicesOf(A), facturesB: invoicesOf(B), cloud: cloudView(cloud) });
    }
    const final = {
      venteB_presente_sur_B: !!B.prepare('SELECT 1 FROM invoices WHERE id = ?').get(IB),
      paiementB_sur_B: !!B.prepare('SELECT 1 FROM payments WHERE invoiceId = ?').get(IB),
      ecritureB_sur_B: !!B.prepare('SELECT 1 FROM ledger_entries WHERE linkedInvoiceId = ?').get(IB),
      auditB_sur_B: !!B.prepare('SELECT 1 FROM audit_logs WHERE entityId = ?').get(IB),
      venteB_dans_cloud: cloud.rows('invoices').some((r) => r.id === IB),
      paiementB_dans_cloud: cloud.rows('payments').some((r) => r.id === IB + '-p1'),
      venteA_presente_sur_A_et_B: !!A.prepare('SELECT 1 FROM invoices WHERE id = ?').get(IA) && !!B.prepare('SELECT 1 FROM invoices WHERE id = ?').get(IA),
    };
    results.S5 = { synchroInitiale: init, etapes: steps, final };
    console.log('[S5] final', JSON.stringify(final));
    A.close(); B.close();
  });

  it('S2 — règles « fantômes » codées en dur : total 0, numéro FAC-066…/2026, séquence', async () => {
    const dir = workDir('s2-fantomes');
    const cloud = new FakeCloud(T, U);
    const C = await createInstallation(dir, 'installation-C', T, U.id);
    C.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('c2000000-0000-4000-8000-000000000001', 'Client', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    addInvoice(C, { id: 'c6600000-0000-4000-8000-000000000066', number: 'FAC-066/PA/2026', tenantId: T, clientId: 'c2000000-0000-4000-8000-000000000001', total: 50000, adminId: U.id });
    addInvoice(C, { id: 'c1010000-0000-4000-8000-000000000101', number: 'FAC-0101/PA/2026', tenantId: T, clientId: 'c2000000-0000-4000-8000-000000000001', total: 0, adminId: U.id, withPayment: false });
    addInvoice(C, { id: 'c1020000-0000-4000-8000-000000000102', number: 'FAC-0102/PA/2026', tenantId: T, clientId: 'c2000000-0000-4000-8000-000000000001', total: 75000, adminId: U.id });
    C.prepare("INSERT OR REPLACE INTO sequences (name, current_value, last_year) VALUES ('invoice', 120, 2026)").run();
    const avant = { ...snapshot(C), factures: invoicesOf(C) };
    const rapport = await sync(C, cloud);
    const apres = { ...snapshot(C), factures: invoicesOf(C) };
    const rapport2 = await sync(C, cloud);
    results.S2 = { avant, rapport, apres, rapport2, cloudApres2: cloudView(cloud), apres2: { ...snapshot(C), factures: invoicesOf(C) } };
    console.log('[S2] avant', JSON.stringify(avant.factures), avant.sequenceFacture2026, '→ après', JSON.stringify(apres.factures), apres.sequenceFacture2026);
    C.close();
  });

  it('S3 — quarantaine : 250 lignes en échec placées avant 10 lignes saines', async () => {
    const dir = workDir('s3-quarantaine');
    const cloud = new FakeCloud(T, U);
    const D = await createInstallation(dir, 'installation-D', T, U.id);
    const ins = D.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, ?, 'active', '2026-11-01', ?, ?)`);
    const fail = D.prepare(`INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at) VALUES ('clients', ?, 'échec simulé', 5, '2026-11-18')`);
    D.transaction(() => {
      for (let i = 0; i < 250; i++) { const id = `d0000000-0000-4000-8000-${String(i).padStart(12, '0')}`; ins.run(id, `Client en quarantaine ${i}`, U.id, T); fail.run(id); }
      for (let i = 0; i < 10; i++) ins.run(`d1000000-0000-4000-8000-${String(i).padStart(12, '0')}`, `Client sain ${i}`, U.id, T);
    })();
    const rapport = await sync(D, cloud);
    const sainsPousses = cloud.rows('clients').filter((r) => String(r.name).startsWith('Client sain')).length;
    const sainsEnAttente = (D.prepare("SELECT COUNT(*) n FROM clients WHERE name LIKE 'Client sain%' AND (synced_at IS NULL OR updated_at > synced_at)").get() as any).n;
    results.S3 = { rapport, sainsPousses, sainsEnAttente, quarantaine: 250 };
    console.log('[S3] lignes saines poussées :', sainsPousses, '/ 10 ; encore en attente :', sainsEnAttente);
    D.close();
  });

  it('S4 — requête réseau figée : absence de délai maximal et verrou conservé', async () => {
    const dir = workDir('s4-fige');
    const cloud = new FakeCloud(T, U);
    const E = await createInstallation(dir, 'installation-E', T, U.id);
    E.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES ('e0000000-0000-4000-8000-000000000001', 'Client', 'active', '2026-11-01', ?, ?)`).run(U.id, T);
    (globalThis as any).__pfDb = E;
    (globalThis as any).__pfCloud = cloud;
    const svc = await import('@/lib/sync/CloudSyncService');
    svc.resetCloudSyncLockForTests();
    cloud.hang.add('upsert');
    let termine = false;
    const p = svc.syncWithCloud('jeton-preflight', { force: true }).then((r: any) => { termine = true; return r; });
    await new Promise((r) => setTimeout(r, 5000));
    const verrouApres5s = svc.getCloudSyncLockState().isSyncRunning;
    const second: any = await svc.syncWithCloud('jeton-preflight', { force: true });
    results.S4 = { termineApres5s: termine, verrouActifApres5s: verrouApres5s, secondeSynchro: { status: second.status, raison: second.reason ?? second.errors?.[0] } };
    cloud.hang.clear();
    cloud.releaseAll();
    await p;
    console.log('[S4] terminée après 5 s :', termine, '; verrou actif :', verrouApres5s, '; seconde synchro :', second.status);
    E.close();
  });
});
