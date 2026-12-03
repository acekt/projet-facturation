/**
 * Lot L2 (ADR-0099) — AUTH-01 : la session ne conserve plus les privilèges d'un utilisateur rétrogradé,
 * désactivé ou supprimé. Vrai `getSession`, vrai cookie signé, base de test.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.SESSION_SECRET = 'l2-revocation-secret-0123456789abcdef-XYZ';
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
import { signSession, getSession } from '@/lib/api/auth';
import { getUsers, updateUser } from '@/app/actions/user.actions';
import { getClients } from '@/app/actions/client.actions';

const TENANT = 'tenant-l2-revocation';

async function loginAs(userId: string, role: string) {
  const payload = { userId, name: userId, role, tenantId: TENANT, exp: Date.now() + 3_600_000 };
  h.jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
}

beforeEach(() => {
  h.jar.clear();
  db.prepare('DELETE FROM users').run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('chef', 'chef', 'hash', 'Chef', 'chef@l2.test', 'admin', 1, '${TENANT}'),
    ('ancien-admin', 'ancien', 'hash', 'Ancien admin', 'ancien@l2.test', 'admin', 1, '${TENANT}'),
    ('vendeur', 'vendeur', 'hash', 'Vendeur', 'vendeur@l2.test', 'user', 1, '${TENANT}')`).run();
});

describe('AUTH-01 — rétrogradation', () => {
  it("un administrateur rétrogradé perd ses droits d'administrateur dès l'action suivante, malgré son cookie « admin »", async () => {
    await loginAs('ancien-admin', 'admin');
    expect((await getUsers()).success, 'contrôle positif : administrateur avant rétrogradation').toBe(true);

    db.prepare("UPDATE users SET role = 'user' WHERE id = 'ancien-admin'").run();

    const res = await getUsers();
    expect(res.success, "l'ancien administrateur gère encore les utilisateurs").toBe(false);
    expect((await getSession())?.role).toBe('user');
  });

  it("la rétrogradation faite par l'administrateur via updateUser s'applique immédiatement", async () => {
    await loginAs('chef', 'admin');
    const r = await updateUser('ancien-admin', { name: 'Ancien admin', role: 'user' } as Parameters<typeof updateUser>[1]);
    expect(r.success, String((r as { error?: string }).error)).toBe(true);

    await loginAs('ancien-admin', 'admin');
    expect((await getUsers()).success).toBe(false);
  });

  it("la promotion s'applique aussi immédiatement (cookie « user », base « admin »)", async () => {
    await loginAs('vendeur', 'user');
    expect((await getUsers()).success).toBe(false);
    db.prepare("UPDATE users SET role = 'admin' WHERE id = 'vendeur'").run();
    expect((await getUsers()).success).toBe(true);
  });
});

describe('AUTH-01 — désactivation et suppression en cours de session', () => {
  it("un utilisateur désactivé pendant sa session est refusé à l'action suivante", async () => {
    await loginAs('vendeur', 'user');
    expect((await getClients()).success, 'contrôle positif').toBe(true);
    db.prepare("UPDATE users SET is_active = 0 WHERE id = 'vendeur'").run();
    expect((await getClients()).success).toBe(false);
    expect(await getSession()).toBeNull();
  });

  it("un utilisateur supprimé pendant sa session est refusé à l'action suivante", async () => {
    await loginAs('vendeur', 'user');
    db.prepare("UPDATE users SET deletedAt = datetime('now') WHERE id = 'vendeur'").run();
    expect(await getSession()).toBeNull();
  });

  it('un cookie dont l’organisation diffère de celle de l’utilisateur est refusé', async () => {
    const payload = { userId: 'vendeur', name: 'vendeur', role: 'user', tenantId: 'autre-organisation', exp: Date.now() + 3_600_000 };
    h.jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
    expect(await getSession()).toBeNull();
  });

  it('un cookie fourni explicitement (proxy) reste une vérification « optimiste », sans lecture de la base', async () => {
    db.prepare("UPDATE users SET is_active = 0 WHERE id = 'vendeur'").run();
    const payload = { userId: 'vendeur', name: 'vendeur', role: 'user', tenantId: TENANT, exp: Date.now() + 3_600_000 };
    const cookie = await signSession(Buffer.from(JSON.stringify(payload)).toString('base64'));
    expect((await getSession(cookie))?.userId).toBe('vendeur');
  });
});
