/**
 * EXPÉRIENCES DE PREFLIGHT — Mission 06. Outils communs :
 *  - FakeCloud : Supabase simulé en mémoire (auth, profiles, tenants, upsert avec
 *    UNIQUE (tenant_id, number), select paginé avec curseur composite, delete), avec
 *    possibilité de bloquer une opération (pour démontrer l'absence de délai maximal) ;
 *  - createInstallation : base SQLite temporaire migrée par le VRAI runner de migrations ;
 *  - workDir : dossier temporaire marqué par un fichier témoin de la mission 06.
 */
import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';

type Row = Record<string, any>;
const NUMBERED = new Set(['invoices', 'quotes', 'credit_notes']);

export function workDir(name: string): string {
  const root = process.env.PREFLIGHT_DIR as string;
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(root, '.cree-par-mission-06'), 'Dossier créé par les expériences de preflight de la mission 06.\n');
  return dir;
}

export class FakeCloud {
  tables = new Map<string, Row[]>();
  private clock = Date.parse('2026-11-18T10:00:00.000Z');
  hang = new Set<string>();
  released: Array<() => void> = [];
  calls: Array<{ op: string; table: string; n: number }> = [];
  constructor(public tenantId: string, public user: { id: string; email: string }) {
    this.rows('profiles').push({ id: user.id, tenant_id: tenantId, role: 'admin' });
    this.rows('tenants').push({ id: tenantId, name: 'Tenant de test', status: 'active', license_expires_at: '2030-12-31T00:00:00.000Z' });
  }
  rows(t: string): Row[] {
    if (!this.tables.has(t)) this.tables.set(t, []);
    return this.tables.get(t)!;
  }
  nextTs(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }
  client() {
    const cloud = this;
    return {
      auth: { getUser: async () => ({ data: { user: cloud.user }, error: null }) },
      from: (t: string) => new Query(cloud, t),
      rpc: async () => ({ data: null, error: null }),
    };
  }
  releaseAll() {
    this.released.splice(0).forEach((r) => r());
  }
}

class Query implements PromiseLike<any> {
  private op: 'select' | 'upsert' | 'delete' = 'select';
  private filters: Array<(r: Row) => boolean> = [];
  private orders: Array<[string, boolean]> = [];
  private lim?: number;
  private payload: Row[] = [];
  private onConflict = 'id';
  private one = false;
  constructor(private cloud: FakeCloud, private table: string) {}
  select() { return this; }
  eq(c: string, v: unknown) { this.filters.push((r) => r[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filters.push((r) => vs.includes(r[c])); return this; }
  gt(c: string, v: string) { this.filters.push((r) => String(r[c]) > v); return this; }
  order(c: string, o?: { ascending?: boolean }) { this.orders.push([c, o?.ascending !== false]); return this; }
  limit(n: number) { this.lim = n; return this; }
  or(expr: string) {
    const m = /^(\w+)\.gt\.([^,]+),and\((\w+)\.eq\.([^,]+),(\w+)\.gt\.([^)]+)\)$/.exec(expr);
    if (!m) throw new Error('FakeCloud.or non supporté : ' + expr);
    const [, c1, v1, c2, v2, c3, v3] = m;
    this.filters.push((r) => String(r[c1]) > v1 || (String(r[c2]) === v2 && String(r[c3]) > v3));
    return this;
  }
  maybeSingle() { this.one = true; return this; }
  single() { this.one = true; return this; }
  upsert(payload: Row[], opts?: { onConflict?: string }) { this.op = 'upsert'; this.payload = payload; this.onConflict = opts?.onConflict ?? 'id'; return this; }
  delete() { this.op = 'delete'; return this; }
  then<A, B>(res?: ((v: any) => A | PromiseLike<A>) | null, rej?: ((e: any) => B | PromiseLike<B>) | null): PromiseLike<A | B> {
    return this.exec().then(res, rej);
  }
  private async exec(): Promise<any> {
    const cloud = this.cloud;
    cloud.calls.push({ op: this.op, table: this.table, n: this.payload.length });
    if (cloud.hang.has(this.op)) {
      // Requête « figée » : ne se résout que lorsque l'expérience la libère
      await new Promise<void>((resolve) => cloud.released.push(resolve));
      return { data: null, error: { message: 'libérée par l’expérience' } };
    }
    const rows = cloud.rows(this.table);
    if (this.op === 'select') {
      let out = rows.filter((r) => this.filters.every((f) => f(r)));
      out = [...out].sort((a, b) => {
        for (const [c, asc] of this.orders) {
          const x = String(a[c] ?? ''), y = String(b[c] ?? '');
          if (x !== y) return (x < y ? -1 : 1) * (asc ? 1 : -1);
        }
        return 0;
      });
      if (this.lim !== undefined) out = out.slice(0, this.lim);
      const data = out.map((r) => ({ ...r }));
      return { data: this.one ? data[0] ?? null : data, error: null };
    }
    if (this.op === 'delete') {
      const keep = rows.filter((r) => !this.filters.every((f) => f(r)));
      const removed = rows.length - keep.length;
      cloud.tables.set(this.table, keep);
      return { data: null, error: null, count: removed };
    }
    // upsert : contrainte UNIQUE (tenant_id, number) sur les documents numérotés, atomique par lot
    const key = this.onConflict;
    if (NUMBERED.has(this.table)) {
      for (const p of this.payload) {
        if (p.number == null) continue;
        const clash = rows.find((r) => r.tenant_id === p.tenant_id && r.number === p.number && r[key] !== p[key])
          || this.payload.find((q) => q !== p && q.tenant_id === p.tenant_id && q.number === p.number);
        if (clash) {
          return { data: null, error: { code: '23505', message: `duplicate key value violates unique constraint "uq_${this.table}_tenant_number"` } };
        }
      }
    }
    for (const p of this.payload) {
      const ts = cloud.nextTs();
      const idx = rows.findIndex((r) => r[key] === p[key]);
      const merged = { ...(idx >= 0 ? rows[idx] : {}), ...p, server_updated_at: ts };
      if (idx >= 0) rows[idx] = merged; else rows.push(merged);
    }
    return { data: null, error: null };
  }
}

/** Base SQLite temporaire d'une « installation », migrée par le vrai runner de migrations. */
export async function createInstallation(dir: string, name: string, tenantId: string, adminId: string): Promise<Database.Database> {
  const file = path.join(dir, `${name}.sqlite`);
  for (const s of ['', '-wal', '-shm']) if (fs.existsSync(file + s)) throw new Error(`Base déjà présente, refus d'écraser : ${file + s}`);
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  (globalThis as any).__pfDb = db;
  const { runMigrations } = await import('@/lib/db/migrations');
  runMigrations(db, file);
  const cols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!cols.includes('tenant_id')) db.prepare('ALTER TABLE settings ADD COLUMN tenant_id TEXT').run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id)
              VALUES (1, 'Entreprise de test', 18, 9.5, 1, 'FAC', 'DEV', 'PA', ?)`).run(tenantId);
  db.prepare(`INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
              VALUES (?, 'admin', 'admin@test.local', 'x', 'Admin test', 'admin', 1, 0, '2026-11-01T00:00:00.000Z', ?)`).run(adminId, tenantId);
  return db;
}

/** Instantané comptable d'une installation (comptes et sommes). */
export function snapshot(db: Database.Database, tenantId?: string) {
  const one = (sql: string, ...p: unknown[]) => (db.prepare(sql).get(...p) as Record<string, number>);
  const tf = tenantId ? ' WHERE tenant_id = ?' : '';
  const p = tenantId ? [tenantId] : [];
  return {
    factures: one(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM invoices${tf}`, ...p),
    lignes: one(`SELECT COUNT(*) n, COALESCE(SUM(total),0) s FROM invoice_items${tf}`, ...p),
    paiements: one(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM payments${tf}`, ...p),
    livre: one(`SELECT COUNT(*) n, COALESCE(SUM(amount),0) s FROM ledger_entries${tf}`, ...p),
    audit: one(`SELECT COUNT(*) n FROM audit_logs${tf}`, ...p),
    sequenceFacture2026: (db.prepare("SELECT current_value v FROM sequences WHERE name = 'invoice'").get() as { v: number } | undefined)?.v ?? null,
    tombstones: one('SELECT COUNT(*) n FROM sync_tombstones'),
  };
}

/** Crée une facture complète (ligne, paiement, écriture liée, trace d'audit), comme le ferait l'application. */
export function addInvoice(db: Database.Database, o: { id: string; number: string; tenantId: string; clientId: string; total: number; adminId: string; withPayment?: boolean }) {
  const now = '2026-11-18T09:00:00.000Z';
  db.prepare(`INSERT INTO invoices (id, number, clientId, clientName, date, dueDate, subtotal, discount, taxBase, tpsAmount, tvaAmount, cssAmount, total, status, subject, createdAt, created_by, tenant_id)
              VALUES (?, ?, ?, 'Client', '2026-11-18', '2026-12-18', ?, 0, ?, 0, 0, 0, ?, ?, 'Vente', ?, ?, ?)`)
    .run(o.id, o.number, o.clientId, o.total, o.total, o.total, o.withPayment === false ? 'UNPAID' : 'PAID', now, o.adminId, o.tenantId);
  db.prepare(`INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id) VALUES (?, ?, 'Prestation', 1, ?, ?, ?)`)
    .run(o.id + '-l1', o.id, o.total, o.total, o.tenantId);
  if (o.withPayment !== false && o.total > 0) {
    db.prepare(`INSERT INTO payments (id, invoiceId, amount, paymentMethod, date, reference, createdAt, created_by, tenant_id) VALUES (?, ?, ?, 'Espèces', '2026-11-18', ?, ?, ?, ?)`)
      .run(o.id + '-p1', o.id, o.total, 'REF-' + o.number, now, o.adminId, o.tenantId);
    db.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, linkedInvoiceId, linkedPaymentId, created_by, createdAt, updatedAt)
                VALUES (?, ?, '2026-11-18', 'IN', 'Règlement Facture Client', ?, ?, 'Espèces', ?, ?, ?, ?, ?)`)
      .run(o.id + '-e1', o.tenantId, 'Règlement ' + o.number, o.total, o.id, o.id + '-p1', o.adminId, now, now);
  }
  db.prepare(`INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id) VALUES (?, ?, 'Admin', 'CREATE_INVOICE', 'invoice', ?, ?, ?, ?)`)
    .run(o.id + '-a1', o.adminId, o.id, 'Création de la facture ' + o.number, now, o.tenantId);
}
