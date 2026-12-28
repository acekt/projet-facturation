/**
 * ADR-0105 (lot B) — quotas de la formule côté poste : un utilisateur actif de plus que `max_users` est refusé,
 * à la création comme à la réactivation, même hors ligne (quota gardé en cache). Et tous les refus de
 * `updateUser` arrivent avant la moindre écriture (auparavant « se désactiver » était refusé après avoir déjà
 * modifié le nom ou le rôle).
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.SESSION_SECRET = 'plan-quota-secret-0123456789abcdef-XYZ';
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
vi.mock('@/lib/sync/cloudMembers', () => ({ enqueueCloudMember: vi.fn() }));

import db from '@/lib/db';
import { signSession } from '@/lib/api/auth';
import { createUser, updateUser } from '@/app/actions/user.actions';
import { updateCachedPlanQuota, getCachedPlanQuota, userQuotaRefusal } from '@/lib/api/license';

const TENANT = 'tenant-plan-quota';

async function loginAs(userId: string, role: string) {
  const payload = { userId, name: userId, role, tenantId: TENANT, exp: Date.now() + 3_600_000 };
  h.jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
}

const nouveau = (n: string) => ({
  name: `Nouveau ${n}`, email: `${n}@quota.test`, username: n, role: 'user' as const,
  password: 'Quota2026x', phone: '', force_password_change: true, is_active: true,
});

beforeEach(async () => {
  h.jar.clear();
  db.prepare('DELETE FROM users').run();
  db.prepare("DELETE FROM sync_meta WHERE key LIKE 'plan:quota:%'").run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('chef', 'chef', 'hash', 'Chef', 'chef@quota.test', 'admin', 1, '${TENANT}'),
    ('vendeur', 'vendeur', 'hash', 'Vendeur', 'vendeur@quota.test', 'user', 1, '${TENANT}'),
    ('ancien', 'ancien', 'hash', 'Ancien', 'ancien@quota.test', 'user', 0, '${TENANT}')`).run();
  await loginAs('chef', 'admin');
});

describe('cache du quota', () => {
  it('garde les limites positives, traite 0 / null / texte comme « illimité »', () => {
    updateCachedPlanQuota(TENANT, { planName: 'Pro', maxUsers: 5, maxDevices: '3' });
    expect(getCachedPlanQuota(TENANT)).toEqual({ planName: 'Pro', maxUsers: 5, maxDevices: 3 });
    updateCachedPlanQuota(TENANT, { planName: 'Libre', maxUsers: 0, maxDevices: 'abc' });
    expect(getCachedPlanQuota(TENANT)).toEqual({ planName: 'Libre', maxUsers: null, maxDevices: null });
    expect(getCachedPlanQuota(null)).toBeNull();
  });

  it('refuse seulement quand la place suivante dépasserait la limite', () => {
    expect(userQuotaRefusal(TENANT, 10), 'poste jamais rattaché : aucun quota connu').toBeNull();
    updateCachedPlanQuota(TENANT, { planName: 'Solo', maxUsers: 2 });
    expect(userQuotaRefusal(TENANT, 1)).toBeNull();
    expect(userQuotaRefusal(TENANT, 2)).toMatch(/Quota d'utilisateurs atteint \(2\/2\) de la formule « Solo »/);
  });
});

describe('createUser', () => {
  it('crée librement sans quota connu', async () => {
    const r = await createUser(nouveau('libre'));
    expect(r.success, String((r as { error?: string }).error)).toBe(true);
  });

  it('refuse un utilisateur actif au-delà du quota, sans rien écrire', async () => {
    updateCachedPlanQuota(TENANT, { planName: 'Solo', maxUsers: 2 });
    const r = await createUser(nouveau('trop'));
    expect(r.success).toBe(false);
    expect((r as { error?: string }).error).toMatch(/Quota d'utilisateurs atteint \(2\/2\)/);
    expect(db.prepare("SELECT COUNT(*) c FROM users WHERE username = 'trop'").get()).toEqual({ c: 0 });
  });

  it('accepte un compte créé inactif (il ne prend pas de place)', async () => {
    updateCachedPlanQuota(TENANT, { planName: 'Solo', maxUsers: 2 });
    const r = await createUser({ ...nouveau('dormant'), is_active: false });
    expect(r.success, String((r as { error?: string }).error)).toBe(true);
  });
});

describe('updateUser', () => {
  it('refuse de réactiver un compte au-delà du quota', async () => {
    updateCachedPlanQuota(TENANT, { planName: 'Solo', maxUsers: 2 });
    const r = await updateUser('ancien', { name: 'Ancien', role: 'user', is_active: true } as Parameters<typeof updateUser>[1]);
    expect(r.success).toBe(false);
    expect((r as { error?: string }).error).toMatch(/Quota d'utilisateurs atteint/);
    expect(db.prepare("SELECT is_active FROM users WHERE id = 'ancien'").get()).toEqual({ is_active: 0 });
  });

  it('réactive dans la limite', async () => {
    updateCachedPlanQuota(TENANT, { planName: 'Équipe', maxUsers: 3 });
    const r = await updateUser('ancien', { name: 'Ancien', role: 'user', is_active: true } as Parameters<typeof updateUser>[1]);
    expect(r.success, String((r as { error?: string }).error)).toBe(true);
    expect(db.prepare("SELECT is_active FROM users WHERE id = 'ancien'").get()).toEqual({ is_active: 1 });
  });

  it("modifier un compte déjà actif ne consomme pas de place, même quota plein", async () => {
    updateCachedPlanQuota(TENANT, { planName: 'Solo', maxUsers: 2 });
    const r = await updateUser('vendeur', { name: 'Vendeur renommé', role: 'user', is_active: true } as Parameters<typeof updateUser>[1]);
    expect(r.success, String((r as { error?: string }).error)).toBe(true);
    expect(db.prepare("SELECT name FROM users WHERE id = 'vendeur'").get()).toEqual({ name: 'Vendeur renommé' });
  });

  it("« se désactiver » est refusé sans avoir déjà modifié le nom", async () => {
    const r = await updateUser('chef', { name: 'Chef renommé', role: 'admin', is_active: false } as Parameters<typeof updateUser>[1]);
    expect(r.success).toBe(false);
    expect((r as { error?: string }).error).toMatch(/désactiver votre propre compte/);
    expect(db.prepare("SELECT name, is_active FROM users WHERE id = 'chef'").get()).toEqual({ name: 'Chef', is_active: 1 });
  });

  it('un email déjà pris renvoie un message clair et ne laisse aucune écriture partielle', async () => {
    const r = await updateUser('vendeur', { name: 'Vendeur', role: 'user', email: 'CHEF@quota.test', password: 'Nouveau2026x' } as Parameters<typeof updateUser>[1]);
    expect(r.success).toBe(false);
    expect((r as { error?: string }).error).toMatch(/existe déjà/);
    expect(db.prepare("SELECT password, email FROM users WHERE id = 'vendeur'").get()).toEqual({ password: 'hash', email: 'vendeur@quota.test' });
  });
});
