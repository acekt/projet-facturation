/**
 * Écran « Problèmes de synchronisation » (2026-12-06, ADR-0098 complément P3) — actions serveur.
 *  - administrateur seulement ; opérateur, rôle inconnu et absence de session refusés ;
 *  - seules les lignes et les conflits de l'organisation de la session sont listés ;
 *  - « Réessayer » efface l'échec d'envoi d'une ligne de l'organisation, ne modifie pas la ligne et trace l'opération ;
 *  - les conflits de numérotation sont seulement affichés.
 * Vrai `getSession` (cookie signé), base de test en mémoire, aucun appel réseau.
 */
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.SESSION_SECRET = 'sync-issues-secret-0123456789abcdef-XYZ';
  const jar = new Map<string, string>();
  const cookieStore = {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => { jar.set(name, String(value)); },
    delete: (name: string) => { jar.delete(name); },
  };
  return { jar, cookieStore };
});

vi.mock('next/headers', () => ({
  cookies: async () => h.cookieStore,
  headers: async () => new Headers(),
}));

import db from '@/lib/db';
import { signSession } from '@/lib/api/auth';
import { ensureSyncSchema } from '@/lib/sync/localSchema';
import { ensureSyncConflictsTable } from '@/lib/db/migrations/0012_sync_conflicts';
import { getSyncIssuesAction, retrySyncRecordAction } from '@/app/actions/sync-issues.actions';

const TENANT = 'tenant-sync-issues';
const OTHER = 'tenant-sync-issues-autre';

async function loginAs(userId: string, role: string, tenantId = TENANT) {
  const payload = { userId, name: userId, role, tenantId, exp: Date.now() + 3_600_000 };
  h.jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
}

const failureOf = (table: string, id: string) =>
  db.prepare('SELECT attempts FROM sync_failures WHERE table_name = ? AND record_id = ?').get(table, id) as { attempts: number } | undefined;

beforeAll(() => {
  ensureSyncSchema(db);
  ensureSyncConflictsTable(db);
});

beforeEach(async () => {
  for (const t of ['sync_failures', 'sync_conflicts', 'invoices', 'clients', 'audit_logs', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-si', 'admin_si', 'hash', 'Admin SI', 'admin@si.test', 'admin', 1, '${TENANT}'),
    ('op-si', 'op_si', 'hash', 'Opérateur SI', 'op@si.test', 'user', 1, '${TENANT}'),
    ('admin-autre', 'admin_autre', 'hash', 'Admin autre', 'admin@autre.test', 'admin', 1, '${OTHER}')`).run();
  db.prepare(`INSERT INTO clients (id, tenant_id, name, created_by) VALUES
    ('cli-si-1', '${TENANT}', 'Client refusé (fictif)', 'admin-si'),
    ('cli-si-autre', '${OTHER}', 'Client autre organisation', 'admin-autre')`).run();
  const now = new Date().toISOString();
  db.prepare(`UPDATE clients SET updated_at = ? WHERE id IN ('cli-si-1', 'cli-si-autre')`).run(new Date(Date.now() - 3_600_000).toISOString());
  const fail = db.prepare(`INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at) VALUES ('clients', ?, ?, 5, ?)`);
  fail.run('cli-si-1', 'new row violates row-level security policy', now);
  fail.run('cli-si-autre', 'refus autre organisation', now);
  const conflict = db.prepare(`INSERT INTO sync_conflicts (table_name, record_id, kind, number, tenant_id, detail, first_seen_at, last_seen_at)
    VALUES ('invoices', ?, 'push_number_collision', ?, ?, 'détail', ?, ?)`);
  conflict.run('inv-si-1', 'FAC-SI-1', TENANT, now, now);
  conflict.run('inv-si-autre', 'FAC-AUTRE-1', OTHER, now, now);
  await loginAs('admin-si', 'admin');
});

describe('Problèmes de synchronisation — lecture', () => {
  it("administrateur : échecs et conflits de SON organisation seulement, la quarantaine est signalée", async () => {
    const res = await getSyncIssuesAction();
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    if (!res.success) return;
    expect(res.data.failures).toEqual([
      expect.objectContaining({ table: 'clients', recordId: 'cli-si-1', label: 'Client refusé (fictif)', attempts: 5, quarantined: true }),
    ]);
    expect(res.data.conflicts.map((c) => c.recordId)).toEqual(['inv-si-1']);
  });

  it('ligne modifiée après son dernier échec : listée, mais plus en quarantaine', async () => {
    db.prepare("UPDATE sync_failures SET last_attempt_at = ? WHERE record_id = 'cli-si-1'").run(new Date(Date.now() - 2 * 3_600_000).toISOString());
    const res = await getSyncIssuesAction();
    expect(res.success && res.data.failures[0].quarantined).toBe(false);
  });

  it.each([['user'], ['superadmin'], ['gestionnaire']])('rôle %j : refusé, rien n’est lu', async (role) => {
    await loginAs('op-si', role);
    const res = await getSyncIssuesAction();
    expect(res.success).toBe(false);
  });

  it('sans session : refusé', async () => {
    h.jar.clear();
    expect((await getSyncIssuesAction()).success).toBe(false);
  });
});

describe('Problèmes de synchronisation — Réessayer', () => {
  it("efface l'échec, ne modifie pas la ligne et trace l'opération", async () => {
    const before = db.prepare("SELECT * FROM clients WHERE id = 'cli-si-1'").get();
    const res = await retrySyncRecordAction('clients', 'cli-si-1');
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(failureOf('clients', 'cli-si-1')).toBeUndefined();
    expect(db.prepare("SELECT * FROM clients WHERE id = 'cli-si-1'").get()).toEqual(before);
    const log = db.prepare("SELECT userId, entityType, entityId, details FROM audit_logs WHERE entityType = 'sync'").get() as Record<string, string> | undefined;
    expect(log).toMatchObject({ userId: 'admin-si', entityId: 'clients#cli-si-1' });
    expect(log?.details).toContain('Client refusé (fictif)');
  });

  it("ligne d'une autre organisation : refus, échec conservé", async () => {
    const res = await retrySyncRecordAction('clients', 'cli-si-autre');
    expect(res.success).toBe(false);
    expect(failureOf('clients', 'cli-si-autre')?.attempts).toBe(5);
  });

  it('table hors synchronisation ou inventée : refus', async () => {
    for (const table of ['users', 'sync_failures', 'clients; DROP TABLE clients']) {
      expect((await retrySyncRecordAction(table, 'cli-si-1')).success).toBe(false);
    }
    expect(failureOf('clients', 'cli-si-1')?.attempts).toBe(5);
  });

  it('opérateur : refus, échec conservé, aucune trace', async () => {
    await loginAs('op-si', 'user');
    const res = await retrySyncRecordAction('clients', 'cli-si-1');
    expect(res.success).toBe(false);
    expect(failureOf('clients', 'cli-si-1')?.attempts).toBe(5);
    expect(db.prepare("SELECT COUNT(*) n FROM audit_logs WHERE entityType = 'sync'").get()).toEqual({ n: 0 });
  });
});
