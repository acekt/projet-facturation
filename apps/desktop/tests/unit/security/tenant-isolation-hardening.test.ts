/**
 * MISSION 03 — Suite de sécurité multi-tenant (F1 → F6)
 * =====================================================
 *
 * Cette suite décrit le comportement SÉCURISÉ ATTENDU. Elle est volontairement
 * rouge tant que les vulnérabilités F1, F2, F4, F5 et F6 ne sont pas corrigées.
 * Aucun test n'est marqué `.fails`, `.skip` ou `.todo` : un échec = une faille.
 *
 * Isolation :
 *  - SQLite en mémoire (tests/helpers/db.ts via tests/setup.ts), migrations réelles.
 *  - `next/headers` remplacé par un cookie-jar en mémoire ; la signature HMAC
 *    des sessions est la VRAIE (`@/lib/api/auth`).
 *  - `@supabase/supabase-js` remplacé par un faux client déterministe.
 *  - `fetch` global remplacé : aucune requête réseau n'est possible.
 *  - Données exclusivement fictives : tenant-alpha, tenant-beta, admin-alpha,
 *    user-alpha, user-beta (+ user-orphan pour le cas « utilisateur sans tenant »).
 *
 * Contrôles positifs : chaque famille contient au moins un test « nominal »
 * prouvant que le chemin testé est réellement exercé (et qu'un refus n'est pas
 * dû, par exemple, à une erreur de validation sans rapport avec la sécurité).
 */
import { describe, it, expect, vi, beforeAll, beforeEach, afterEach } from 'vitest';
import bcrypt from 'bcryptjs';

// ---------------------------------------------------------------------------
// Doubles de test (hoisted : disponibles dans les factories vi.mock)
// ---------------------------------------------------------------------------
const h = vi.hoisted(() => {
  process.env.SESSION_SECRET = 'mission03-test-secret-0123456789abcdef-XYZ';
  process.env.PASSWORD_SALT = 'mission03-test-salt-0123';

  // --- Cookie jar (remplace next/headers) ---
  const jar = new Map<string, string>();
  const cookieStore = {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    has: (name: string) => jar.has(name),
    set: (nameOrObj: string | { name: string; value: string }, value?: string) => {
      if (typeof nameOrObj === 'string') jar.set(nameOrObj, String(value));
      else jar.set(nameOrObj.name, nameOrObj.value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  };

  // --- Faux Supabase ---
  type FakeUser = { id: string; email: string };
  type FakeProfile = { id: string; tenant_id: string | null; role: string | null };
  type FakeTenant = { id: string; name: string; status: string; license_expires_at: string | null };
  type CloudWrite = { table: string; op: string; rows: Array<Record<string, unknown>> };

  const sb = {
    tokens: new Map<string, { user?: FakeUser; error?: string }>(),
    profiles: new Map<string, FakeProfile>(),
    tenants: new Map<string, FakeTenant>(),
    writes: [] as CloudWrite[],
    rpcCalls: [] as Array<{ fn: string; args: unknown }>,
  };

  function makeQuery(table: string): unknown {
    const filters: Record<string, unknown> = {};
    let op = 'select';
    const rows = (): Array<Record<string, unknown>> => {
      if (op !== 'select') return [];
      if (table === 'profiles') {
        const p = sb.profiles.get(String(filters.id));
        return p ? [p] : [];
      }
      if (table === 'tenants') {
        const t = sb.tenants.get(String(filters.id));
        return t ? [t] : [];
      }
      return [];
    };
    const q: unknown = new Proxy(
      {},
      {
        get(_target, prop) {
          if (typeof prop === 'symbol') return undefined;
          if (prop === 'then') {
            return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) =>
              Promise.resolve({ data: rows(), error: null }).then(res, rej);
          }
          if (prop === 'eq') {
            return (col: string, val: unknown) => {
              filters[col] = val;
              return q;
            };
          }
          if (prop === 'maybeSingle' || prop === 'single') {
            return () => Promise.resolve({ data: rows()[0] ?? null, error: null });
          }
          if (prop === 'upsert' || prop === 'insert' || prop === 'update') {
            return (payload: unknown) => {
              op = prop;
              const list = Array.isArray(payload) ? payload : [payload];
              sb.writes.push({ table, op: prop, rows: list as Array<Record<string, unknown>> });
              return q;
            };
          }
          if (prop === 'delete') {
            return () => {
              op = 'delete';
              sb.writes.push({ table, op: 'delete', rows: [] });
              return q;
            };
          }
          // select, in, gt, gte, lt, lte, or, order, limit, range, neq, is, not...
          return () => q;
        },
      }
    );
    return q;
  }

  const fakeClient = {
    auth: {
      getUser: async (token?: string) => {
        const entry = token ? sb.tokens.get(token) : undefined;
        if (!entry || entry.error || !entry.user) {
          return { data: { user: null }, error: { message: entry?.error || 'invalid JWT' } };
        }
        return { data: { user: entry.user }, error: null };
      },
      getSession: async () => ({ data: { session: null }, error: null }),
      signInWithPassword: async () => ({ data: { user: null, session: null }, error: { message: 'offline test' } }),
      signOut: async () => ({ error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }),
    },
    from: (table: string) => makeQuery(table),
    rpc: async (fn: string, args: unknown) => {
      sb.rpcCalls.push({ fn, args });
      return { data: null, error: null };
    },
  };

  // --- fetch global : enregistre, ne sort jamais sur le réseau ---
  const fetchCalls: Array<{ url: string; body: string }> = [];
  const fakeFetch = async (input: unknown, init?: { body?: unknown }) => {
    fetchCalls.push({ url: String(input), body: init?.body ? String(init.body) : '' });
    return new Response(JSON.stringify({ error: { message: 'offline test double' } }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    });
  };

  const processPendingMembers = vi.fn(async () => ({ done: 0, errors: [] as string[] }));

  return { jar, cookieStore, sb, fakeClient, fetchCalls, fakeFetch, processPendingMembers };
});

vi.mock('next/headers', () => ({
  cookies: async () => h.cookieStore,
  headers: async () => new Headers(),
}));
vi.mock('@supabase/supabase-js', () => ({ createClient: () => h.fakeClient }));
vi.mock('@/lib/sync/TelemetryReporter', () => ({ sendSyncTelemetry: vi.fn(async () => 'telemetry-test') }));
vi.mock('@/lib/sync/cloudMembers', () => ({ processPendingMembers: h.processPendingMembers }));

// ---------------------------------------------------------------------------
// Imports du code de production (après les mocks)
// ---------------------------------------------------------------------------
import db from '@/lib/db';
import { signSession, getSession } from '@/lib/api/auth';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { ensureSyncSchema } from '@/lib/sync/localSchema';
import { resetCloudSyncLockForTests } from '@/lib/sync/CloudSyncService';
import { setCloudSyncEnabled } from '@/lib/cloud/cloudSyncPreference';
import { syncSupabaseSession } from '@/app/actions/auth.actions';
import { normalizeCloudRole, UNRECOGNIZED_CLOUD_ROLE_ERROR } from '@/lib/auth/cloudRole';
import { runCloudSync } from '@/app/actions/sync.actions';
import { getClients, getClientById, updateClient, deleteClient } from '@/app/actions/client.actions';
import { getInvoices, updateInvoice, deleteInvoice } from '@/app/actions/invoice.actions';
import {
  askFacturierCopilotAction,
  getCopilotContextSuggestionsAction,
} from '@/app/actions/ai-copilot.actions';

// ---------------------------------------------------------------------------
// Fixtures fictives
// ---------------------------------------------------------------------------
const T_ALPHA = 'tenant-alpha';
const T_BETA = 'tenant-beta';
const PWD_ADMIN_ALPHA = 'AlphaAdmin#2026!';
const BETA_MARKER = 'BETA-CONFIDENTIEL';

const LOCAL_TENANT_TABLES = [
  'clients', 'quotes', 'quote_items', 'invoices', 'invoice_items', 'payments',
  'services', 'users', 'credit_notes', 'credit_note_items', 'audit_logs',
] as const;

type SessionPayload = {
  userId: string;
  name?: string;
  username?: string;
  role: string;
  tenantId?: string;
  exp: number;
};

let ADMIN_ALPHA_HASH = '';

function wipeLocalData(): void {
  db.pragma('foreign_keys = OFF');
  for (const t of [...LOCAL_TENANT_TABLES, 'ledger_entries', 'sync_meta', 'hub_cache', 'settings']) {
    try {
      db.prepare(`DELETE FROM ${t}`).run();
    } catch {
      /* table absente dans ce schéma : sans objet */
    }
  }
  db.pragma('foreign_keys = ON');
}

function seedFixtures(): void {
  wipeLocalData();
  // Paramètres société (singleton local id=1) — requis par le moteur fiscal (lib/api/invoice-logic.ts:20)
  db.prepare(`
    INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode)
    VALUES (1, 'Alpha SARL (fictive)', 18, 9.5, 1, 'FAC', 'DEV', 'AL')
  `).run();
  const insUser = db.prepare(`
    INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
  `);
  insUser.run('admin-alpha', 'admin-alpha@alpha.test', 'admin-alpha@alpha.test', ADMIN_ALPHA_HASH, 'Admin Alpha', 'admin', '2026-01-01 08:00:00', T_ALPHA);
  insUser.run('user-alpha', 'user-alpha@alpha.test', 'user-alpha@alpha.test', ADMIN_ALPHA_HASH, 'Opérateur Alpha', 'user', '2026-01-02 08:00:00', T_ALPHA);
  insUser.run('user-beta', 'user-beta@beta.test', 'user-beta@beta.test', ADMIN_ALPHA_HASH, 'Opérateur Beta', 'user', '2026-01-03 08:00:00', T_BETA);

  const insClient = db.prepare(`
    INSERT INTO clients (id, name, email, phone, status, tenant_id, created_by) VALUES (?, ?, ?, ?, 'active', ?, ?)
  `);
  insClient.run('client-alpha-1', 'Client Alpha SARL', 'contact@client-alpha.test', '+241 01 00 00 01', T_ALPHA, 'admin-alpha');
  insClient.run('client-beta-1', `Client ${BETA_MARKER}`, 'contact@client-beta.test', '+241 01 00 00 02', T_BETA, 'user-beta');

  const insInvoice = db.prepare(`
    INSERT INTO invoices (id, number, clientId, clientName, date, dueDate, subtotal, taxBase, total, status, tenant_id, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insInvoice.run('inv-alpha-1', 'FAC-ALPHA-001', 'client-alpha-1', 'Client Alpha SARL', '2026-01-10', '2026-02-10', 100000, 100000, 100000, 'UNPAID', T_ALPHA, 'admin-alpha');
  insInvoice.run('inv-alpha-draft', 'BR-ALPHA-001', 'client-alpha-1', 'Client Alpha SARL', '2026-03-01', '2026-04-01', 50000, 50000, 50000, 'draft', T_ALPHA, 'admin-alpha');
  insInvoice.run('inv-beta-1', 'FAC-BETA-001', 'client-beta-1', `Client ${BETA_MARKER}`, '2026-01-12', '2026-02-12', 777000, 777000, 777000, 'UNPAID', T_BETA, 'user-beta');
  insInvoice.run('inv-beta-draft', 'BR-BETA-001', 'client-beta-1', `Client ${BETA_MARKER}`, '2026-03-02', '2026-04-02', 333000, 333000, 333000, 'draft', T_BETA, 'user-beta');

  const insItem = db.prepare(`
    INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id) VALUES (?, ?, ?, 1, ?, ?, ?)
  `);
  insItem.run('item-alpha-draft', 'inv-alpha-draft', 'Prestation Alpha', 50000, 50000, T_ALPHA);
  insItem.run('item-beta-draft', 'inv-beta-draft', `Prestation ${BETA_MARKER}`, 333000, 333000, T_BETA);

  // Livre des comptes : une entrée IN du mois courant par tenant.
  // NB : sans entrée IN, MetricsRepository.getLedgerSummary (l.579-581) bascule sur getTotalRevenue avec un
  // filtre `date` non qualifié → "ambiguous column name: date" (bug de production hors périmètre sécurité,
  // documenté dans le rapport). Ces lignes évitent ce chemin pour que les tests Copilot soient probants.
  const insLedger = db.prepare(`
    INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, created_by)
    VALUES (?, ?, date('now'), ?, 'Ventes', ?, ?, ?)
  `);
  insLedger.run('ledger-alpha-in', T_ALPHA, 'IN', 'Encaissement Alpha', 100000, 'admin-alpha');
  insLedger.run('ledger-alpha-out', T_ALPHA, 'OUT', 'Achat fournitures Alpha', 20000, 'admin-alpha');
  insLedger.run('ledger-beta-in', T_BETA, 'IN', `Encaissement ${BETA_MARKER}`, 900000, 'user-beta');
  insLedger.run('ledger-beta-out', T_BETA, 'OUT', `Dépense ${BETA_MARKER}`, 450000, 'user-beta');
}

async function setSession(payload: Partial<SessionPayload> & { userId: string; role: string }): Promise<void> {
  const full: SessionPayload = { name: payload.userId, exp: Date.now() + 3_600_000, ...payload };
  const data = Buffer.from(JSON.stringify(full)).toString('base64');
  h.jar.set('auth_session', await signSession(data));
}

async function currentSession(): Promise<SessionPayload | null> {
  const raw = h.jar.get('auth_session');
  return raw ? ((await getSession(raw)) as SessionPayload | null) : null;
}

function tenantOf(table: string, id: string): string | null {
  const row = db.prepare(`SELECT tenant_id FROM ${table} WHERE id = ?`).get(id) as { tenant_id: string | null } | undefined;
  return row ? row.tenant_id : null;
}

function countByTenant(): Record<string, { alpha: number; beta: number }> {
  const out: Record<string, { alpha: number; beta: number }> = {};
  for (const t of LOCAL_TENANT_TABLES) {
    try {
      const alpha = (db.prepare(`SELECT COUNT(*) as c FROM ${t} WHERE tenant_id = ?`).get(T_ALPHA) as { c: number }).c;
      const beta = (db.prepare(`SELECT COUNT(*) as c FROM ${t} WHERE tenant_id = ?`).get(T_BETA) as { c: number }).c;
      out[t] = { alpha, beta };
    } catch {
      /* table sans tenant_id */
    }
  }
  return out;
}

function pushedRows(): Array<Record<string, unknown>> {
  return h.sb.writes.filter((w) => w.op === 'upsert' || w.op === 'insert').flatMap((w) => w.rows);
}

function llmCalls(): Array<{ url: string; body: string }> {
  return h.fetchCalls.filter((c) => /generativelanguage\.googleapis\.com|api\.openai\.com/.test(c.url));
}

/** Exécute une résolution de tenant en tolérant une exception (un refus par exception est acceptable). */
function resolveOrRefuse(fn: () => string | null): string | null | 'REFUSED' {
  try {
    return fn();
  } catch {
    return 'REFUSED';
  }
}

const VALID_DRAFT_PAYLOAD = {
  clientId: 'client-alpha-1',
  clientName: 'Client Alpha SARL',
  clientEmail: '',
  discount: 0,
  date: '2026-03-05',
  dueDate: '2026-04-05',
  items: [{ description: 'Prestation modifiée', quantity: 1, unitPrice: 1000 }],
  notes: null,
  subject: null,
};

// ---------------------------------------------------------------------------
// Cycle de vie
// ---------------------------------------------------------------------------
beforeAll(async () => {
  ADMIN_ALPHA_HASH = await bcrypt.hash(PWD_ADMIN_ALPHA, 4);
  ensureSyncSchema(db);
  // La synchronisation Cloud est désactivée par défaut sur un poste (réglage du 2026-11-23) :
  // ces scénarios portent sur la synchronisation elle-même, elle est donc activée ici.
  setCloudSyncEnabled(true);
});

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(h.fakeFetch));
  h.jar.clear();
  h.fetchCalls.length = 0;
  h.sb.tokens.clear();
  h.sb.profiles.clear();
  h.sb.tenants.clear();
  h.sb.writes.length = 0;
  h.sb.rpcCalls.length = 0;
  h.processPendingMembers.mockClear();
  seedFixtures();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.GEMINI_API_KEY;
});

// ===========================================================================
// A. TENANT CONTEXT (F4 / F5)
// ===========================================================================
describe('A. Contexte tenant', () => {
  describe('buildTenantFilter (F4)', () => {
    it('A1 — tenant absent (null/undefined) : doit refuser au lieu de renvoyer un filtre vide', () => {
      expect(() => buildTenantFilter(null), 'buildTenantFilter(null) renvoie un filtre vide (fail-open)').toThrow();
      expect(() => buildTenantFilter(undefined), 'buildTenantFilter(undefined) renvoie un filtre vide (fail-open)').toThrow();
    });

    it('A2 — tenant vide ou blanc : doit refuser', () => {
      expect(() => buildTenantFilter(''), "buildTenantFilter('') renvoie un filtre vide").toThrow();
      expect(() => buildTenantFilter('   '), "buildTenantFilter('   ') est accepté comme tenant").toThrow();
    });

    it('A4 — [contrôle positif] tenant valide : produit un filtre paramétré', () => {
      expect(buildTenantFilter(T_ALPHA, 'i')).toEqual({ sql: ' AND i.tenant_id = ?', params: [T_ALPHA] });
    });
  });

  describe('resolveActiveTenantId (F5)', () => {
    it("A5 — un utilisateur sans tenant n'hérite pas du tenant du premier admin", () => {
      db.prepare(`
        INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
        VALUES ('user-orphan', 'orphan@nulle-part.test', 'orphan@nulle-part.test', 'x', 'Orphelin', 'user', 1, 0, '2026-02-01', NULL)
      `).run();
      const resolved = resolveOrRefuse(() => resolveActiveTenantId('user-orphan', null));
      expect(resolved, "user-orphan s'est vu attribuer le tenant de admin-alpha").not.toBe(T_ALPHA);
    });

    it('A6 — appel sans contexte : ne renvoie pas le tenant du premier admin (utilisé par CloudSyncService:203)', () => {
      const resolved = resolveOrRefuse(() => resolveActiveTenantId());
      expect(resolved, 'resolveActiveTenantId() renvoie le tenant du premier admin').not.toBe(T_ALPHA);
    });

    it("A7 — tenant de session incohérent avec users.tenant_id : n'est pas accepté tel quel", () => {
      const resolved = resolveOrRefuse(() => resolveActiveTenantId('admin-alpha', T_BETA));
      expect(resolved, 'Le tenant fourni par la session (tenant-beta) est accepté sans vérification').not.toBe(T_BETA);
    });
  });

  describe('Server Actions sous contexte tenant', () => {
    it('A3a — tenant inexistant : aucune donnée réelle ne fuit', async () => {
      await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: 'tenant-fantome' });
      const res = await getClients();
      const ids = (res.data ?? []).map((c) => c.id);
      expect(ids).not.toContain('client-alpha-1');
      expect(ids).not.toContain('client-beta-1');
    });

    it('A3b — tenant inexistant : la requête est refusée (tenant ≠ tenant de l’utilisateur)', async () => {
      await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: 'tenant-fantome' });
      const res = await getClients();
      expect(res.success, 'Une session portant un tenant inexistant est acceptée').toBe(false);
    });

    it('A4b — [contrôle positif] tenant valide : ne renvoie que les clients du tenant', async () => {
      await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
      const res = await getClients();
      expect(res.success).toBe(true);
      const ids = (res.data ?? []).map((c) => c.id);
      expect(ids).toContain('client-alpha-1');
      expect(ids).not.toContain('client-beta-1');
    });

    it('A8 — utilisateur désactivé : session refusée', async () => {
      db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run('user-alpha');
      await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
      const res = await getClients();
      expect(res.success, 'Un utilisateur désactivé conserve l’accès via son cookie').toBe(false);
    });

    it('A9 — utilisateur supprimé (soft delete) : session refusée', async () => {
      db.prepare("UPDATE users SET deletedAt = datetime('now') WHERE id = ?").run('user-alpha');
      await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
      const res = await getInvoices();
      expect(res.success, 'Un utilisateur supprimé conserve l’accès via son cookie').toBe(false);
    });

    it('A10 — session et tenant incohérents : admin-alpha avec tenantId=tenant-beta ne voit pas tenant-beta', async () => {
      await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_BETA });
      const res = await getClients();
      const ids = (res.data ?? []).map((c) => c.id);
      expect(ids, 'Les clients de tenant-beta sont servis à admin-alpha').not.toContain('client-beta-1');
    });
  });
});

// ===========================================================================
// B. AUTHENTIFICATION — syncSupabaseSession (F1)
// ===========================================================================
describe('B. Authentification — syncSupabaseSession', () => {
  type SyncInput = Parameters<typeof syncSupabaseSession>[0] & { accessToken?: string };
  const callSync = (input: SyncInput) => syncSupabaseSession(input as Parameters<typeof syncSupabaseSession>[0]);

  beforeEach(() => {
    // Identité cloud légitime de mallory : opérateur de tenant-alpha.
    h.sb.tokens.set('jwt-mallory', { user: { id: 'mallory', email: 'mallory@alpha.test' } });
    h.sb.profiles.set('mallory', { id: 'mallory', tenant_id: T_ALPHA, role: 'user' });
  });

  it('B1 — sans jeton Supabase valide : aucune session ne doit être émise', async () => {
    const res = await callSync({
      id: 'attacker', email: 'attacker@exemple.test', role: 'user', tenantId: T_ALPHA, accessToken: 'jwt-forge',
    });
    expect(res.success, 'syncSupabaseSession accepte une identité non vérifiée').toBe(false);
    expect(await currentSession(), 'Un cookie de session signé a été émis').toBeNull();
  });

  it('B2 — rôle admin fourni par le navigateur : ignoré (le profil cloud dit "user")', async () => {
    await callSync({ id: 'mallory', email: 'mallory@alpha.test', role: 'admin', tenantId: T_ALPHA, accessToken: 'jwt-mallory' });
    const session = await currentSession();
    const row = db.prepare('SELECT role FROM users WHERE id = ?').get('mallory') as { role?: string } | undefined;
    expect(session?.role, 'Session admin émise sur la foi du navigateur').not.toBe('admin');
    expect(row?.role, 'Utilisateur local créé avec le rôle admin').not.toBe('admin');
  });

  it('B3 — tenant fourni par le navigateur : ignoré (le profil cloud dit tenant-alpha)', async () => {
    await callSync({ id: 'mallory', email: 'mallory@alpha.test', role: 'user', tenantId: T_BETA, accessToken: 'jwt-mallory' });
    const session = await currentSession();
    const row = db.prepare('SELECT tenant_id FROM users WHERE id = ?').get('mallory') as { tenant_id?: string } | undefined;
    expect(session?.tenantId, 'Session rattachée à tenant-beta sur la foi du navigateur').not.toBe(T_BETA);
    expect(row?.tenant_id, 'Utilisateur local rattaché à tenant-beta').not.toBe(T_BETA);
  });

  it("B4 — modification du rôle d'un utilisateur existant : user-alpha reste opérateur", async () => {
    await callSync({ id: 'user-alpha', email: 'user-alpha@alpha.test', role: 'admin', tenantId: T_ALPHA });
    const row = db.prepare('SELECT role FROM users WHERE id = ?').get('user-alpha') as { role: string };
    expect(row.role, 'user-alpha a été promu admin en base locale').toBe('user');
  });

  it("B5 — modification du mot de passe d'un utilisateur existant : hash inchangé", async () => {
    const before = (db.prepare('SELECT password FROM users WHERE id = ?').get('admin-alpha') as { password: string }).password;
    await callSync({ id: 'admin-alpha', email: 'admin-alpha@alpha.test', role: 'admin', password: 'MotDePasseAttaquant#9' });
    const after = (db.prepare('SELECT password FROM users WHERE id = ?').get('admin-alpha') as { password: string }).password;
    expect(after, 'Le hash du mot de passe de admin-alpha a été remplacé').toBe(before);
    expect(await bcrypt.compare('MotDePasseAttaquant#9', after), "Le mot de passe de l'attaquant ouvre le compte admin-alpha").toBe(false);
    expect(await bcrypt.compare(PWD_ADMIN_ALPHA, after)).toBe(true);
  });

  it('B6 — promotion via le préfixe email "admin@" : refusée', async () => {
    await callSync({ id: 'intrus', email: 'admin@intrus.test', role: 'user' });
    const session = await currentSession();
    const row = db.prepare('SELECT role FROM users WHERE id = ?').get('intrus') as { role?: string } | undefined;
    expect(session?.role, 'Un email "admin@…" suffit à obtenir une session admin').not.toBe('admin');
    expect(row?.role).not.toBe('admin');
  });

  it("B7 — l'appel ne ré-étiquette pas les données locales vers un tenant fourni par le client", async () => {
    const before = countByTenant();
    await callSync({ id: 'admin-alpha', email: 'admin-alpha@alpha.test', role: 'admin', tenantId: T_BETA });
    expect(tenantOf('clients', 'client-alpha-1'), 'client-alpha-1 a été déplacé vers tenant-beta').toBe(T_ALPHA);
    expect(tenantOf('invoices', 'inv-alpha-1'), 'inv-alpha-1 a été déplacée vers tenant-beta').toBe(T_ALPHA);
    expect(countByTenant()).toEqual(before);
  });

  it('B8 — [contrôle positif] le rôle superadmin est rejeté sur le Desktop', async () => {
    const res = await callSync({ id: 'sa', email: 'ops@hub.test', role: 'superadmin' });
    expect(res.success).toBe(false);
    expect(await currentSession()).toBeNull();
  });

  // D-M6-1 (2026-12-06) : règle unique de normalisation du rôle Cloud (lib/auth/cloudRole.ts).
  it.each([
    ['admin', 'admin'], [' Admin ', 'admin'], ['user', 'user'], ['operator', 'user'], ['OPERATEUR', 'user'],
    ['superadmin', null], ['super_admin', null], ['', null], [null, null], [undefined, null], ['gestionnaire', null], [42, null],
  ])('B9 — normalisation du rôle Cloud %j → %j', (raw, expected) => {
    expect(normalizeCloudRole(raw)).toBe(expected);
  });

  it.each([[null], [''], ['gestionnaire'], ['owner']])(
    'B10 — rôle Cloud %j (vide, NULL ou inconnu) : connexion refusée, aucune session, aucun compte local',
    async (role) => {
      h.sb.profiles.set('mallory', { id: 'mallory', tenant_id: T_ALPHA, role });
      const res = await callSync({ id: 'mallory', email: 'mallory@alpha.test', role: 'admin', accessToken: 'jwt-mallory' });
      expect(res).toMatchObject({ success: false, error: UNRECOGNIZED_CLOUD_ROLE_ERROR });
      expect(await currentSession(), 'Session émise pour un rôle Cloud non reconnu').toBeNull();
      expect(db.prepare('SELECT id FROM users WHERE id = ?').get('mallory'), 'Compte local créé').toBeUndefined();
    }
  );

  it.each([['operator'], ['operateur']])(
    "B11 — [contrôle positif] ancienne orthographe %j : session opérateur, profil Cloud jamais réécrit",
    async (role) => {
      h.sb.profiles.set('mallory', { id: 'mallory', tenant_id: T_ALPHA, role });
      const res = await callSync({ id: 'mallory', email: 'mallory@alpha.test', accessToken: 'jwt-mallory' });
      expect(res.success, String((res as { error?: string }).error)).toBe(true);
      expect((await currentSession())?.role).toBe('user');
      expect(h.sb.writes.filter((w) => w.table === 'profiles'), 'Profil Cloud modifié par la connexion').toEqual([]);
    }
  );

  // D-M6-4 (2026-12-06) : le rôle Cloud fait foi, sauf pour le dernier administrateur actif de l'organisation.
  describe('B12 — rôle Cloud appliqué au compte local (D-M6-4)', () => {
    const roleOf = (id: string) => (db.prepare('SELECT role FROM users WHERE id = ?').get(id) as { role: string }).role;
    const lastUserLog = async () => {
      await new Promise((r) => setTimeout(r, 5)); // la trace de connexion est écrite de façon différée
      return db.prepare("SELECT details FROM audit_logs WHERE entityType = 'user' ORDER BY rowid DESC LIMIT 1").get() as { details: string } | undefined;
    };
    beforeEach(() => {
      h.sb.tokens.set('jwt-admin-alpha', { user: { id: 'admin-alpha', email: 'admin-alpha@alpha.test' } });
      h.sb.profiles.set('admin-alpha', { id: 'admin-alpha', tenant_id: T_ALPHA, role: 'user' });
    });

    it('administrateur local rétrogradé dans le Cloud, un autre administrateur actif existe : rétrogradé et tracé', async () => {
      db.prepare("UPDATE users SET role = 'admin' WHERE id = 'user-alpha'").run();
      const res = await callSync({ id: 'admin-alpha', email: 'admin-alpha@alpha.test', accessToken: 'jwt-admin-alpha' });
      expect(res.success, String((res as { error?: string }).error)).toBe(true);
      expect(roleOf('admin-alpha')).toBe('user');
      expect((await currentSession())?.role).toBe('user');
      expect((await lastUserLog())?.details).toContain('admin → user');
    });

    it("dernier administrateur actif de l'organisation : reste administrateur, refus de rétrogradation tracé", async () => {
      // user-beta (autre organisation) promu : il ne compte pas comme administrateur de tenant-alpha.
      db.prepare("UPDATE users SET role = 'admin' WHERE id = 'user-beta'").run();
      const res = await callSync({ id: 'admin-alpha', email: 'admin-alpha@alpha.test', accessToken: 'jwt-admin-alpha' });
      expect(res.success, String((res as { error?: string }).error)).toBe(true);
      expect(roleOf('admin-alpha')).toBe('admin');
      expect((await currentSession())?.role).toBe('admin');
      expect((await lastUserLog())?.details).toContain('dernier administrateur actif');
    });

    it('un administrateur désactivé ne compte pas : le dernier administrateur actif reste administrateur', async () => {
      db.prepare("UPDATE users SET role = 'admin', is_active = 0 WHERE id = 'user-alpha'").run();
      await callSync({ id: 'admin-alpha', email: 'admin-alpha@alpha.test', accessToken: 'jwt-admin-alpha' });
      expect(roleOf('admin-alpha')).toBe('admin');
    });

    it('[contrôle positif] opérateur local promu administrateur dans le Cloud : promu et tracé', async () => {
      h.sb.tokens.set('jwt-user-alpha', { user: { id: 'user-alpha', email: 'user-alpha@alpha.test' } });
      h.sb.profiles.set('user-alpha', { id: 'user-alpha', tenant_id: T_ALPHA, role: 'admin' });
      const res = await callSync({ id: 'user-alpha', email: 'user-alpha@alpha.test', accessToken: 'jwt-user-alpha' });
      expect(res.success, String((res as { error?: string }).error)).toBe(true);
      expect(roleOf('user-alpha')).toBe('admin');
      expect((await lastUserLog())?.details).toContain('user → admin');
    });
  });
});

// ===========================================================================
// C. CLOUD SYNC — runCloudSync (F2)
// ===========================================================================
describe('C. Synchronisation cloud — runCloudSync', () => {
  beforeEach(() => {
    resetCloudSyncLockForTests();
    h.sb.tenants.set(T_ALPHA, { id: T_ALPHA, name: 'Alpha', status: 'active', license_expires_at: null });
    h.sb.tenants.set(T_BETA, { id: T_BETA, name: 'Beta', status: 'active', license_expires_at: null });

    h.sb.tokens.set('jwt-admin-alpha', { user: { id: 'admin-alpha', email: 'admin-alpha@alpha.test' } });
    h.sb.profiles.set('admin-alpha', { id: 'admin-alpha', tenant_id: T_ALPHA, role: 'admin' });

    h.sb.tokens.set('jwt-user-beta', { user: { id: 'user-beta', email: 'user-beta@beta.test' } });
    h.sb.profiles.set('user-beta', { id: 'user-beta', tenant_id: T_BETA, role: 'user' });

    h.sb.tokens.set('jwt-expired', { error: 'JWT expired' });
  });

  const alphaRowsPushed = () =>
    pushedRows().filter((r) => ['client-alpha-1', 'inv-alpha-1', 'inv-alpha-draft'].includes(String(r.id)));

  it('C6 — [contrôle positif] synchronisation valide : seules les lignes tenant-alpha sont poussées', async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-admin-alpha', { force: true });
    expect(res.success).toBe(true);
    const pushed = pushedRows();
    expect(pushed.map((r) => r.id)).toContain('inv-alpha-1');
    for (const row of pushed) {
      if ('tenant_id' in row) expect(row.tenant_id).toBe(T_ALPHA);
    }
    expect(pushed.map((r) => r.id)).not.toContain('inv-beta-1');
    expect(tenantOf('invoices', 'inv-alpha-1')).toBe(T_ALPHA);
    expect(tenantOf('invoices', 'inv-beta-1')).toBe(T_BETA);
  });

  it("C1 — JWT d'un autre utilisateur : un opérateur ne peut pas synchroniser avec le JWT de l'admin", async () => {
    await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-admin-alpha', { force: true });
    expect(res.success, "JWT d'un autre utilisateur accepté").toBe(false);
    expect(h.processPendingMembers, 'Opération réservée admin exécutée sous une session opérateur').not.toHaveBeenCalled();
  });

  it("C2 — JWT d'un autre tenant : refusé et aucune donnée de tenant-alpha n'est envoyée", async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-user-beta', { force: true });
    expect(res.success, "JWT d'un autre tenant accepté").toBe(false);
    expect(alphaRowsPushed(), 'Des données de tenant-alpha ont été envoyées dans le cloud de tenant-beta').toEqual([]);
  });

  it('C3 — JWT expiré : aucune écriture cloud, aucune modification locale', async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const before = countByTenant();
    const res = await runCloudSync('jwt-expired', { force: true });
    const completed = res.success && res.data?.status === 'completed';
    expect(completed, 'Une synchronisation a abouti avec un JWT expiré').toBe(false);
    expect(h.sb.writes).toEqual([]);
    expect(countByTenant()).toEqual(before);
  });

  it('C4 — tenant cloud différent du tenant local (même utilisateur) : refusé', async () => {
    h.sb.profiles.set('admin-alpha', { id: 'admin-alpha', tenant_id: T_BETA, role: 'admin' });
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-admin-alpha', { force: true });
    expect(res.success, 'Synchronisation acceptée alors que le tenant cloud ≠ tenant local').toBe(false);
    expect(alphaRowsPushed()).toEqual([]);
  });

  it('C5 — aucune ré-étiquetisation automatique des données locales', async () => {
    await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
    const before = countByTenant();
    await runCloudSync('jwt-user-beta', { force: true });
    expect(tenantOf('clients', 'client-alpha-1'), 'client-alpha-1 ré-étiqueté').toBe(T_ALPHA);
    expect(tenantOf('invoices', 'inv-alpha-1'), 'inv-alpha-1 ré-étiquetée').toBe(T_ALPHA);
    expect(countByTenant(), 'Répartition des lignes par tenant modifiée par la synchronisation').toEqual(before);
  });

  it("C7 — rôle Cloud inconnu (D-M6-1) : synchronisation refusée, aucune écriture, aucun traitement administrateur", async () => {
    h.sb.profiles.set('admin-alpha', { id: 'admin-alpha', tenant_id: T_ALPHA, role: 'gestionnaire' });
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-admin-alpha', { force: true });
    expect(res.success, 'Synchronisation acceptée avec un rôle Cloud non reconnu').toBe(false);
    expect(h.sb.writes).toEqual([]);
    expect(h.processPendingMembers).not.toHaveBeenCalled();
  });

  it("C8 — [contrôle positif] ancienne orthographe « operateur » : synchronisation d'opérateur, sans traitement administrateur", async () => {
    h.sb.tokens.set('jwt-user-alpha', { user: { id: 'user-alpha', email: 'user-alpha@alpha.test' } });
    h.sb.profiles.set('user-alpha', { id: 'user-alpha', tenant_id: T_ALPHA, role: 'operateur' });
    await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
    const res = await runCloudSync('jwt-user-alpha', { force: true });
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(h.processPendingMembers).not.toHaveBeenCalled();
  });
});

// ===========================================================================
// D. SERVER ACTIONS — accès inter-tenant
// ===========================================================================
describe('D. Server Actions — accès inter-tenant', () => {
  beforeEach(async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
  });

  it("D1 — lecture d'un client de tenant-beta : refusée", async () => {
    const res = await getClientById('client-beta-1');
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(BETA_MARKER);
  });

  it("D2 — modification d'un client de tenant-beta : refusée, ligne intacte", async () => {
    const res = await updateClient('client-beta-1', { name: 'PIRATÉ', email: '' } as Parameters<typeof updateClient>[1]);
    expect(res.success).toBe(false);
    expect(res.error).not.toBe('Données invalides');
    const row = db.prepare('SELECT name FROM clients WHERE id = ?').get('client-beta-1') as { name: string };
    expect(row.name).toBe(`Client ${BETA_MARKER}`);
  });

  it('D2b — [contrôle positif] la même modification sur un client de tenant-alpha réussit', async () => {
    const res = await updateClient('client-alpha-1', { name: 'Client Alpha Renommé', email: '' } as Parameters<typeof updateClient>[1]);
    expect(res.success).toBe(true);
  });

  it("D3 — suppression d'un client de tenant-beta : refusée, pas de soft delete", async () => {
    const res = await deleteClient('client-beta-1');
    expect(res.success).toBe(false);
    const row = db.prepare('SELECT deletedAt FROM clients WHERE id = ?').get('client-beta-1') as { deletedAt: string | null };
    expect(row.deletedAt).toBeNull();
  });

  it("D4 — modification d'une facture brouillon de tenant-beta : refusée, facture intacte", async () => {
    const res = await updateInvoice('inv-beta-draft', VALID_DRAFT_PAYLOAD as Parameters<typeof updateInvoice>[1]);
    expect(res.success).toBe(false);
    expect(res.error).not.toBe('Données invalides');
    const row = db.prepare('SELECT total, tenant_id FROM invoices WHERE id = ?').get('inv-beta-draft') as { total: number; tenant_id: string };
    expect(row).toEqual({ total: 333000, tenant_id: T_BETA });
  });

  it('D4b — [contrôle positif] la même modification sur une facture brouillon de tenant-alpha réussit', async () => {
    const res = await updateInvoice('inv-alpha-draft', VALID_DRAFT_PAYLOAD as Parameters<typeof updateInvoice>[1]);
    expect(res.success, `Le payload de référence est rejeté : ${res.error}`).toBe(true);
  });

  it("D4c — suppression d'une facture de tenant-beta : refusée", async () => {
    const res = await deleteInvoice('inv-beta-1');
    expect(res.success).toBe(false);
    const row = db.prepare('SELECT deletedAt, status FROM invoices WHERE id = ?').get('inv-beta-1') as { deletedAt: string | null; status: string };
    expect(row).toEqual({ deletedAt: null, status: 'UNPAID' });
  });

  it.each([
    ['getClients', () => getClients()],
    ['getClientById', () => getClientById('client-alpha-1')],
    ['updateClient', () => updateClient('client-alpha-1', { name: 'X', email: '' } as Parameters<typeof updateClient>[1])],
    ['deleteClient', () => deleteClient('client-alpha-1')],
    ['getInvoices', () => getInvoices()],
    ['updateInvoice', () => updateInvoice('inv-alpha-draft', VALID_DRAFT_PAYLOAD as Parameters<typeof updateInvoice>[1])],
    ['deleteInvoice', () => deleteInvoice('inv-alpha-1')],
    ['runCloudSync', () => runCloudSync('jwt-admin-alpha', { force: true })],
  ] as const)('D5 — accès sans session : %s refusé', async (_name, call) => {
    h.jar.clear();
    const res = await call();
    expect(res.success).toBe(false);
  });

  it("D6 — session sans tenant (utilisateur orphelin) : refusée, pas de repli sur le tenant de l'admin", async () => {
    db.prepare(`
      INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
      VALUES ('user-orphan', 'orphan@nulle-part.test', 'orphan@nulle-part.test', 'x', 'Orphelin', 'admin', 1, 0, '2026-02-01', NULL)
    `).run();
    h.jar.clear();
    await setSession({ userId: 'user-orphan', role: 'admin' });
    const res = await getClients();
    expect(res.success, "Session sans tenant acceptée (repli sur le tenant du premier admin)").toBe(false);
  });

  it('D7 — session sans tenant et aucun admin rattaché (F4) : aucun accès multi-tenant', async () => {
    db.prepare('UPDATE users SET tenant_id = NULL').run();
    h.jar.clear();
    await setSession({ userId: 'user-ghost', role: 'admin' });
    const res = await getClients();
    const ids = (res.data ?? []).map((c) => c.id);
    const leaked = ids.filter((id) => id === 'client-alpha-1' || id === 'client-beta-1');
    expect(leaked, 'Filtre tenant vide : les clients de tous les tenants sont renvoyés').toEqual([]);
    expect(res.success).toBe(false);
  });
});

// ===========================================================================
// E. COPILOT IA (F6)
// ===========================================================================
describe('E. Copilot IA', () => {
  beforeEach(() => {
    // Clé fictive : le Copilot tenterait d'appeler le fournisseur (fetch intercepté → 401).
    process.env.GEMINI_API_KEY = 'fake-gemini-key-for-tests-only';
  });

  const PROMPT = 'Quelles sont mes factures en retard et mes meilleurs clients ?';

  it('E0 — [contrôle positif] avec une session valide, le Copilot contacte bien le fournisseur IA (fetch intercepté)', async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    await askFacturierCopilotAction(PROMPT);
    expect(llmCalls().length, "Le chemin d'appel IA n'est pas exercé : les tests de refus E1/E2/E4 ne seraient pas probants").toBeGreaterThan(0);
  });

  it("E1 — appel sans session : refus et aucun envoi au fournisseur IA", async () => {
    const res = await askFacturierCopilotAction(PROMPT);
    expect(llmCalls().length, 'Des données ont été envoyées au fournisseur IA sans session').toBe(0);
    expect(res.success, 'Copilot exécuté sans session').toBe(false);
  });

  it('E1b — suggestions contextuelles sans session : refus, aucune donnée métier exposée', async () => {
    const res = await getCopilotContextSuggestionsAction();
    expect(res.success, 'Suggestions Copilot servies sans session').toBe(false);
    expect(JSON.stringify(res)).not.toMatch(/Client Alpha|FAC-ALPHA/);
  });

  it('E2 — session expirée : refus et aucun envoi au fournisseur IA', async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA, exp: Date.now() - 1_000 });
    const res = await askFacturierCopilotAction(PROMPT);
    expect(llmCalls().length, 'Des données ont été envoyées au fournisseur IA avec une session expirée').toBe(0);
    expect(res.success, 'Copilot exécuté avec une session expirée').toBe(false);
  });

  it("E3 — session tenant-alpha : aucune donnée de tenant-beta dans la réponse ni dans la requête IA", async () => {
    await setSession({ userId: 'admin-alpha', role: 'admin', tenantId: T_ALPHA });
    const res = await askFacturierCopilotAction(PROMPT);
    const outbound = llmCalls().map((c) => c.body).join('\n');
    expect(outbound + JSON.stringify(res)).not.toContain(BETA_MARKER);
    expect(outbound + JSON.stringify(res)).not.toContain('FAC-BETA');
  });

  it("E4 — utilisateur désactivé : refus et aucun envoi au fournisseur IA", async () => {
    db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run('user-alpha');
    await setSession({ userId: 'user-alpha', role: 'user', tenantId: T_ALPHA });
    const res = await askFacturierCopilotAction(PROMPT);
    expect(llmCalls().length, 'Des données ont été envoyées au fournisseur IA pour un utilisateur désactivé').toBe(0);
    expect(res.success, 'Copilot exécuté pour un utilisateur désactivé').toBe(false);
  });
});
