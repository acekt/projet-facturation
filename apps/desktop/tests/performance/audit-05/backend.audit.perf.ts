/**
 * OUTIL D'AUDIT — Mission 05 (performance). Ne fait pas partie de l'application.
 *
 * Banc « backend + SQLite » : exécute les vraies Server Actions (appel direct, sans HTTP)
 * sur une base SQLite TEMPORAIRE alimentée de données synthétiques, via le vrai module
 * `lib/db.ts` (WAL, cache de requêtes, Proxy) grâce à TEST_DB_PATH.
 *
 * Ce que ce banc NE mesure PAS : sérialisation RSC/Flight, transport HTTP, rendu React.
 * Les tailles de charge utile sont des tailles JSON (approximation de la charge Flight).
 *
 * Lancement : PERF_TIER=S|M|L PERF_DB_DIR=<dossier> npx vitest run --config tests/performance/audit-05/vitest.audit-05.config.ts
 */
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { monitorEventLoopDelay } from 'perf_hooks';
import { measure, jsonBytes, prng, percentile } from './stats';
import { seedSynthetic, uid, PERF_ADMIN_ID, PERF_TENANT, PERF_PASSWORD, VOLUMES, type Tier } from './seed';

const cookieJar = new Map<string, string>();
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (cookieJar.has(name) ? { name, value: cookieJar.get(name) as string } : undefined),
    set: (name: string, value: string) => { cookieJar.set(name, value); },
    delete: (name: string) => { cookieJar.delete(name); },
    has: (name: string) => cookieJar.has(name),
    getAll: () => [...cookieJar].map(([name, value]) => ({ name, value })),
  }),
  headers: async () => new Headers(),
}));

const tier = (process.env.PERF_TIER || 'S') as Tier;
const dbPath = process.env.TEST_DB_PATH as string;
const outDir = process.env.PERF_DB_DIR || path.dirname(dbPath);
const results: Record<string, unknown> = { tier, volumes: VOLUMES[tier], node: process.version, platform: `${process.platform} ${process.arch}`, startedAt: new Date().toISOString() };
const rnd = prng(42);

// Itérations adaptées au volume (les appels lourds sont moins répétés en L)
const IT = { S: { light: 200, heavy: 50, boot: 20 }, M: { light: 100, heavy: 20, boot: 10 }, L: { light: 50, heavy: 8, boot: 5 } }[tier];

let db: any;
let A: Record<string, any> = {};
let seed: ReturnType<typeof seedSynthetic>;

async function signAdminSession() {
  const { signSession } = await import('@/lib/api/auth');
  const data = Buffer.from(JSON.stringify({ userId: PERF_ADMIN_ID, name: 'Admin Banc', role: 'admin', tenantId: PERF_TENANT, force_password_change: 0, exp: Date.now() + 3_600_000 })).toString('base64');
  cookieJar.set('auth_session', await signSession(data));
}

const ok = (r: any) => !r || r.success === false;

beforeAll(async () => {
  if (!/facturier-perf-audit-[SML]\.sqlite$/.test(dbPath)) throw new Error('TEST_DB_PATH inattendu : ' + dbPath);
  const reuse = process.env.PERF_REUSE_DB === '1';
  if (!reuse) for (const suffix of ['', '-wal', '-shm']) fs.rmSync(dbPath + suffix, { force: true });

  const tImport = performance.now();
  db = (await import('@/lib/db')).default;
  // lib/db.ts charge ces deux migrations par `require` relatif, non résolu sous Vitest :
  // on les exécute explicitement, comme le fait l'application au démarrage.
  (await import('@/lib/api/logo-storage')).migrateInlineLogoToDisk(db);
  (await import('@/lib/db/migrateLegacy')).migrateLegacyDatabase(db, dbPath);
  results.initBaseVideEtMigrations_ms = +(performance.now() - tImport).toFixed(1);
  // Constat : sur une base neuve, settings.tenant_id n'est pas créé (ajout seulement par migrateLegacy
  // si une migration héritée est nécessaire). On reproduit le schéma observé sur la base de dev.
  const settingsCols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
  results.baseNeuve_settingsTenantId = settingsCols.includes('tenant_id');
  if (!results.baseNeuve_settingsTenantId && !reuse) db.prepare('ALTER TABLE settings ADD COLUMN tenant_id TEXT').run();

  if (reuse) {
    // Variante « installation mise à jour » : base déjà alimentée, sans les index factures absents de la base de dev
    const v = VOLUMES[tier];
    seed = { tier, durationMs: 0, counts: {}, clientIds: Array.from({ length: v.clients }, (_, i) => uid(0xc1, i)), serviceIds: Array.from({ length: v.services }, (_, i) => uid(0x51, i)), invoiceIds: Array.from({ length: v.invoices }, (_, i) => uid(0xf1, i)), quoteIds: Array.from({ length: v.quotes }, (_, i) => uid(0xd1, i)) };
    if (process.env.PERF_DROP_INVOICE_INDEXES === '1') {
      const dropped: string[] = [];
      for (const idx of ['idx_invoices_deletedAt', 'idx_invoices_clientId', 'idx_invoices_quoteId', 'idx_invoices_tenant', 'idx_invoices_tenant_date', 'idx_invoices_tenant_number', 'idx_invoices_client_status']) {
        if (db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name=?").get(idx)) { db.prepare(`DROP INDEX ${idx}`).run(); dropped.push(idx); }
      }
      results.variante = { nom: 'schéma de la base dev (index factures absents)', indexSupprimes: dropped };
    }
    await signAdminSession().catch(() => {});
  } else {
  seed = seedSynthetic(db, tier, dbPath);
  db.pragma('wal_checkpoint(TRUNCATE)');
  results.seed = { durationMs: +seed.durationMs.toFixed(0), counts: seed.counts, dbFileMo: +(fs.statSync(dbPath).size / 1024 / 1024).toFixed(1) };
  }
  results.sqlite_stat1 = !!db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'sqlite_stat1'").get();

  A = {
    ...(await import('@/app/actions/client.actions')),
    ...(await import('@/app/actions/service.actions')),
    ...(await import('@/app/actions/settings.actions')),
    ...(await import('@/app/actions/credit-note.actions')),
    ...(await import('@/app/actions/quote.actions')),
    ...(await import('@/app/actions/invoice.actions')),
    ...(await import('@/app/actions/payment.actions')),
    ...(await import('@/app/actions/stock.actions')),
    ...(await import('@/app/actions/dashboard.actions')),
    ...(await import('@/app/actions/ledger.actions')),
    ...(await import('@/app/actions/user.actions')),
    ...(await import('@/app/actions/audit.actions')),
    ...(await import('@/app/actions/auth.actions')),
  };
  await signAdminSession();
});

afterAll(() => {
  results.finishedAt = new Date().toISOString();
  // Libellé de passe : évite qu'une exécution partielle (-t ...) écrase les résultats d'une autre
  const label = process.env.PERF_RUN_LABEL ? `-${process.env.PERF_RUN_LABEL}` : '';
  const file = path.join(outDir, `results-backend-${tier}${label}.json`);
  fs.writeFileSync(file, JSON.stringify(results, null, 2));
  console.log(`[audit-05] Résultats écrits : ${file}`);
});

describe(`Audit 05 — backend/SQLite (niveau ${tier})`, () => {
  it('lectures : Server Actions (latence p50/p90/p95/p99, taille JSON)', async () => {
    const reads: Array<[string, () => Promise<any>, number]> = [
      ['getSession (HMAC)', async () => (await import('@/lib/api/auth')).getSession(), IT.light],
      ['getSettings', () => A.getSettings(), IT.light],
      ['getServices', () => A.getServices(), IT.light],
      ['getClients', () => A.getClients(), IT.heavy],
      ['getUsers', () => A.getUsers(), IT.light],
      ['getQuotes', () => A.getQuotes(), IT.heavy],
      ['getInvoices', () => A.getInvoices(), IT.heavy],
      ['getPayments', () => A.getPayments(), IT.heavy],
      ['getCreditNotes', () => A.getCreditNotes(), IT.heavy],
      ['getStockCatalog', () => A.getStockCatalog(), IT.heavy],
      ['getDashboardMetrics(month)', () => A.getDashboardMetrics('month'), IT.heavy],
      ['getDashboardMetrics(year)', () => A.getDashboardMetrics('year'), IT.heavy],
      ['getDashboardMetrics(all)', () => A.getDashboardMetrics('all'), IT.heavy],
      ['getLedgerViewDataAction(mois courant)', () => A.getLedgerViewDataAction({ month: '2026-11' }), IT.heavy],
      ['getPaginatedAuditLogs(p1)', () => A.getPaginatedAuditLogs(1, 10, '', 'ALL', 'ALL', 'desc'), IT.heavy],
      ['getInvoiceById (aléatoire)', () => A.getInvoiceById(seed.invoiceIds[rnd.int(0, seed.invoiceIds.length - 1)]), IT.light],
      ['getInitialAppBootstrap (connexion)', () => A.getInitialAppBootstrap(), IT.boot],
    ];
    const out: Record<string, unknown> = {};
    for (const [name, fn, iterations] of reads) {
      const { stats, last } = await measure(fn, { iterations, warmup: 2, isFailure: ok });
      const payload = last && last.data !== undefined ? jsonBytes(last.data) : jsonBytes(last);
      out[name] = { ...stats, charge_json_ko: +(payload / 1024).toFixed(1), succes_dernier_appel: last?.success !== false };
      console.log(`[${tier}] ${name.padEnd(40)} p50=${stats.p50_ms}ms p95=${stats.p95_ms}ms max=${stats.max_ms}ms échecs=${stats.echecs}/${stats.n} json=${(payload / 1024).toFixed(1)}Ko`);
    }
    results.lectures = out;
    expect(Object.keys(out).length).toBe(reads.length);
  });

  it('bootstrap : blocage de la boucle d’événements pendant getInitialAppBootstrap', async () => {
    const h = monitorEventLoopDelay({ resolution: 1 });
    h.enable();
    // Une requête « santé » concurrente : combien attend-elle si elle arrive pendant le bootstrap ?
    const t0 = performance.now();
    let healthWaitMs = 0;
    const boot = A.getInitialAppBootstrap();
    const health = new Promise<void>((resolve) => setImmediate(() => { healthWaitMs = performance.now() - t0; resolve(); }));
    await Promise.all([boot, health]);
    h.disable();
    results.bootstrapBoucleEvenements = {
      delaiMax_ms: +(h.max / 1e6).toFixed(1),
      delaiP99_ms: +(h.percentile(99) / 1e6).toFixed(1),
      attenteRequeteConcurrente_ms: +healthWaitMs.toFixed(1),
    };
    console.log(`[${tier}] bootstrap: blocage max boucle=${(h.max / 1e6).toFixed(1)}ms, requête concurrente servie après ${healthWaitMs.toFixed(1)}ms`);
    expect(healthWaitMs).toBeGreaterThanOrEqual(0);
  });

  it('recherche de clients (prédicat exact de components/pages/clients.tsx, côté navigateur)', async () => {
    const res = await A.getClients();
    const clients = res.data as Array<any>;
    const search = (q: string, sortBy: string) => {
      const filtered = clients.filter((client) => {
        if (client.deletedAt) return false;
        if (!q) return true;
        return (
          client.name.toLowerCase().includes(q) || (client.email || '').toLowerCase().includes(q) ||
          (client.phone || '').toLowerCase().includes(q) || (client.nif || '').toLowerCase().includes(q) ||
          (client.rccm || '').toLowerCase().includes(q) || (client.address || '').toLowerCase().includes(q)
        );
      });
      if (sortBy === 'default') return filtered;
      return [...filtered].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base' }));
    };
    const q1 = await measure(() => search('client 0042', 'default'), { iterations: IT.light });
    const q2 = await measure(() => search('sarl', 'alpha_asc'), { iterations: IT.heavy });
    const q3 = await measure(() => search('', 'alpha_asc'), { iterations: IT.heavy });
    results.rechercheClients = { nbClients: clients.length, 'filtre nom (sans tri)': q1.stats, 'filtre large + tri alpha fr': q2.stats, 'liste complète + tri alpha fr': q3.stats };
    console.log(`[${tier}] recherche clients (${clients.length}) : filtre p95=${q1.stats.p95_ms}ms ; filtre+tri p95=${q2.stats.p95_ms}ms ; tri complet p95=${q3.stats.p95_ms}ms`);
  });

  it('écritures : création de devis (5 lignes) et connexion (bcrypt)', async () => {
    const quote = (i: number) => ({
      clientId: seed.clientIds[i % seed.clientIds.length], clientName: 'Client banc', clientEmail: '', discount: 0, date: '2026-11-17',
      items: Array.from({ length: 5 }, (_, k) => ({ serviceId: seed.serviceIds[(i + k) % seed.serviceIds.length], description: `Ligne ${k}`, quantity: k % 2 ? 1.5 : 2, unitPrice: 25_000 + k * 1000 })),
      notes: null, subject: 'Devis banc', validUntil: '2026-12-17',
    });
    const create = await measure((i) => A.createQuote(quote(Math.max(0, i))), { iterations: IT.heavy * 2, warmup: 1, isFailure: ok });
    const sample = await A.createQuote(quote(1));
    const login = await measure(() => A.loginUser({ username: 'perf-admin@audit.local', password: PERF_PASSWORD }), { iterations: tier === 'L' ? 5 : 10, warmup: 1, isFailure: ok });
    await signAdminSession();
    results.ecritures = { createQuote_5lignes: create.stats, createQuote_echantillon: { success: sample?.success, error: sample?.error }, loginUser_bcrypt: login.stats };
    console.log(`[${tier}] createQuote p50=${create.stats.p50_ms}ms p95=${create.stats.p95_ms}ms échecs=${create.stats.echecs} (${sample?.success ? 'ok' : sample?.error}) ; loginUser p50=${login.stats.p50_ms}ms`);
  });

  it('charge simulée : K appelants concurrents dans un même processus (sérialisation)', async () => {
    const mix: Array<() => Promise<any>> = [
      () => A.getInvoiceById(seed.invoiceIds[rnd.int(0, seed.invoiceIds.length - 1)]),
      () => A.getSettings(),
      () => A.getClients(),
      () => A.getDashboardMetrics('month'),
      () => A.getLedgerViewDataAction({ month: '2026-11' }),
    ];
    const levels = tier === 'L' ? [1, 5, 10, 25] : [1, 5, 10, 25, 50];
    const perCaller = tier === 'L' ? 3 : 6;
    const out: Record<string, unknown> = {};
    for (const k of levels) {
      const lat: number[] = [];
      let fail = 0;
      const cpu0 = process.cpuUsage();
      const t0 = performance.now();
      await Promise.all(Array.from({ length: k }, async (_, c) => {
        for (let j = 0; j < perCaller; j++) {
          const s = performance.now();
          try { const r = await mix[(c + j) % mix.length](); if (ok(r)) fail++; } catch { fail++; }
          lat.push(performance.now() - s);
        }
      }));
      const wall = performance.now() - t0;
      const cpu = process.cpuUsage(cpu0);
      lat.sort((a, b) => a - b);
      out[`K=${k}`] = {
        operations: lat.length, echecs: fail, p50_ms: +percentile(lat, 50).toFixed(1), p90_ms: +percentile(lat, 90).toFixed(1),
        p95_ms: +percentile(lat, 95).toFixed(1), p99_ms: +percentile(lat, 99).toFixed(1), max_ms: +lat[lat.length - 1].toFixed(1),
        debit_ops_s: +((lat.length / wall) * 1000).toFixed(1), cpu_ms: +((cpu.user + cpu.system) / 1000).toFixed(0),
      };
      console.log(`[${tier}] K=${k}: ${JSON.stringify(out[`K=${k}`])}`);
    }
    results.chargeSimulee = out;
  });

  it('endurance : appels répétés, dérive mémoire et cache de requêtes', async () => {
    const total = tier === 'L' ? 600 : tier === 'M' ? 1500 : 3000;
    const mix: Array<() => Promise<any>> = [
      () => A.getInvoiceById(seed.invoiceIds[rnd.int(0, seed.invoiceIds.length - 1)]),
      () => A.getSettings(), () => A.getServices(), () => A.getDashboardMetrics('month'),
      () => A.getPaginatedAuditLogs(1 + rnd.int(0, 20), 10, '', 'ALL', 'ALL', 'desc'),
      () => A.getClients(),
    ];
    const cache = (globalThis as any).statementCache as Map<string, unknown> | undefined;
    const samples: Array<{ appels: number; heapMo: number; rssMo: number; requetesEnCache: number; p95_ms: number }> = [];
    let window: number[] = [];
    let fail = 0;
    for (let i = 1; i <= total; i++) {
      const s = performance.now();
      try { const r = await mix[i % mix.length](); if (ok(r)) fail++; } catch { fail++; }
      window.push(performance.now() - s);
      if (i % Math.floor(total / 10) === 0) {
        if (global.gc) global.gc();
        const m = process.memoryUsage();
        window.sort((a, b) => a - b);
        samples.push({ appels: i, heapMo: +(m.heapUsed / 1048576).toFixed(1), rssMo: +(m.rss / 1048576).toFixed(1), requetesEnCache: cache?.size ?? -1, p95_ms: +percentile(window, 95).toFixed(2) });
        window = [];
      }
    }
    results.endurance = { appels: total, echecs: fail, gcForce: !!global.gc, echantillons: samples };
    console.log(`[${tier}] endurance: ${JSON.stringify(samples.map((s) => [s.appels, s.heapMo, s.requetesEnCache, s.p95_ms]))}`);
  });

  it('copilot : coût local (contexte, requêtes, taille du prompt) — fournisseur IA simulé, aucun appel réseau', async () => {
    const { askFacturierCopilotAction } = await import('@/app/actions/ai-copilot.actions');
    const realFetch = globalThis.fetch;
    const bodies: number[] = [];
    let networkAttempts = 0;
    globalThis.fetch = (async (_url: unknown, init?: { body?: unknown }) => {
      networkAttempts++;
      bodies.push(Buffer.byteLength(String(init?.body ?? ''), 'utf8'));
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'Réponse simulée du banc.' }] } }] }), { status: 200, headers: { 'content-type': 'application/json' } });
    }) as typeof fetch;
    try {
      const prompts = ['Quel est mon chiffre d’affaires ce mois-ci ?', 'Quelles factures sont impayées ?', 'Résume la trésorerie du trimestre'];
      const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: `Message d’historique ${i} `.repeat(20) }));
      const run = await measure((i) => askFacturierCopilotAction(prompts[Math.abs(i) % prompts.length], 'dashboard', history as any), { iterations: tier === 'L' ? 6 : 15, warmup: 1, isFailure: ok });
      const sorted = [...bodies].sort((a, b) => a - b);
      results.copilot = {
        tempsLocal: run.stats,
        requetesFournisseur: networkAttempts,
        tailleRequeteFournisseur_ko: { min: +(sorted[0] / 1024).toFixed(1), p50: +(percentile(sorted, 50) / 1024).toFixed(1), max: +(sorted[sorted.length - 1] / 1024).toFixed(1) },
        tokensEstimes_p50: Math.round(percentile(sorted, 50) / 4),
        succesDernierAppel: run.last?.success,
        erreurDernierAppel: run.last?.success === false ? run.last?.error : undefined,
      };
      console.log(`[${tier}] copilot local p50=${run.stats.p50_ms}ms p95=${run.stats.p95_ms}ms ; requête fournisseur p50=${(percentile(sorted, 50) / 1024).toFixed(1)}Ko`);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it('plans d’exécution : EXPLAIN QUERY PLAN de toutes les requêtes exécutées (cache de requêtes)', () => {
    const cache = (globalThis as any).statementCache as Map<string, unknown>;
    const plans: Array<{ sql: string; plan: string[]; scans: string[]; tempBtree: boolean }> = [];
    for (const sql of cache.keys()) {
      if (!/^\s*(SELECT|WITH)/i.test(sql)) continue;
      try {
        const n = (sql.replace(/'[^']*'/g, '').match(/\?/g) || []).length;
        const rows = db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array(n).fill(null)) as Array<{ detail: string }>;
        const plan = rows.map((r) => r.detail);
        plans.push({
          sql: sql.replace(/\s+/g, ' ').trim().slice(0, 400),
          plan,
          scans: plan.filter((d) => /^SCAN /.test(d) && !/USING (COVERING )?INDEX/.test(d)),
          tempBtree: plan.some((d) => /USE TEMP B-TREE/.test(d)),
        });
      } catch (e) {
        plans.push({ sql: sql.slice(0, 200), plan: ['ERREUR: ' + String(e)], scans: [], tempBtree: false });
      }
    }
    // Requêtes du chemin de synchronisation et de la réparation à la lecture (non exécutées par les actions ci-dessus)
    const extra: Record<string, string> = {
      'sync push invoice_items': "SELECT * FROM invoice_items WHERE tenant_id = ? AND (synced_at IS NULL OR updated_at > synced_at) LIMIT 200",
      'sync fantômes': "SELECT id FROM invoices WHERE total <= 0 OR number LIKE 'FAC-066%/2026%'",
      'factures par client': 'SELECT COUNT(*) FROM invoices WHERE clientId = ? AND deletedAt IS NULL',
      'factures par devis': 'SELECT id FROM invoices WHERE quoteId = ? AND deletedAt IS NULL',
    };
    const extraPlans: Record<string, string[]> = {};
    for (const [k, sql] of Object.entries(extra)) {
      const n = (sql.replace(/'[^']*'/g, '').match(/\?/g) || []).length;
      extraPlans[k] = (db.prepare('EXPLAIN QUERY PLAN ' + sql).all(...Array(n).fill(null)) as Array<{ detail: string }>).map((r) => r.detail);
    }
    results.plans = { requetesAnalysees: plans.length, avecScanComplet: plans.filter((p) => p.scans.length).length, avecTriTemporaire: plans.filter((p) => p.tempBtree).length, detail: plans, complementaires: extraPlans };
    console.log(`[${tier}] plans: ${plans.length} requêtes, ${plans.filter((p) => p.scans.length).length} avec SCAN complet, ${plans.filter((p) => p.tempBtree).length} avec tri temporaire`);
    expect(plans.length).toBeGreaterThan(0);
  });
});
