/**
 * Réglage « Synchronisation Cloud » du poste (décision de l'utilisateur, 2026-11-23).
 * Désactivé par défaut : aucune connexion, synchronisation ni création de compte Supabase.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockGetSession, mockCreateClient, mockSyncWithCloud } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockCreateClient: vi.fn(),
  mockSyncWithCloud: vi.fn(),
}));

vi.mock('@/lib/api/auth', () => ({ getSession: mockGetSession }));
vi.mock('@supabase/supabase-js', () => ({ createClient: mockCreateClient }));
vi.mock('@/lib/sync/CloudSyncService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync/CloudSyncService')>()),
  syncWithCloud: mockSyncWithCloud,
}));

import { isCloudSyncEnabled, setCloudSyncEnabled, resetCloudSyncPreferenceForTests } from '@/lib/cloud/cloudSyncPreference';
import { getCloudSyncPreference, setCloudSyncPreference } from '@/app/actions/cloud-preference.actions';
import { runCloudSync } from '@/app/actions/sync.actions';
import { SupabaseSessionManager, CloudSyncDisabledError } from '@/lib/auth/supabaseSession';

beforeEach(() => {
  vi.clearAllMocks();
  resetCloudSyncPreferenceForTests();
  localStorage.clear();
  mockGetSession.mockResolvedValue({ userId: 'admin-1', role: 'admin', name: 'Admin', tenantId: 't1' });
});

describe('Réglage du poste', () => {
  it('est désactivé par défaut', async () => {
    expect(isCloudSyncEnabled()).toBe(false);
    expect((await getCloudSyncPreference()).data).toEqual({ enabled: false });
  });

  it('seul un administrateur peut le modifier', async () => {
    mockGetSession.mockResolvedValue({ userId: 'user-1', role: 'user', tenantId: 't1' });
    const refused = await setCloudSyncPreference(true);
    expect(refused.success).toBe(false);
    expect(isCloudSyncEnabled()).toBe(false);

    mockGetSession.mockResolvedValue({ userId: 'admin-1', role: 'admin', name: 'Admin', tenantId: 't1' });
    const accepted = await setCloudSyncPreference(true);
    expect(accepted.success).toBe(true);
    expect(isCloudSyncEnabled()).toBe(true);
  });
});

describe('Serveur : aucune synchronisation tant que le réglage est désactivé', () => {
  it('runCloudSync ne contacte pas Supabase', async () => {
    const res = await runCloudSync('jwt');
    expect(res.success).toBe(true);
    expect(res.data).toMatchObject({ status: 'skipped', reason: 'disabled' });
    expect(mockSyncWithCloud).not.toHaveBeenCalled();
  });

  it('runCloudSync synchronise une fois le réglage activé', async () => {
    setCloudSyncEnabled(true);
    mockSyncWithCloud.mockResolvedValue({ status: 'completed', tenantId: 't1', pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] });
    const res = await runCloudSync('jwt', { force: true });
    expect(res.success).toBe(true);
    expect(mockSyncWithCloud).toHaveBeenCalledTimes(1);
  });
});

describe('Navigateur : aucun client Supabase tant que le réglage est désactivé', () => {
  it('connexion refusée sans créer de client ni contacter le réseau', async () => {
    const manager = new SupabaseSessionManager();
    manager.setEnabled(false);
    await expect(manager.login('a@b.c', 'x')).rejects.toBeInstanceOf(CloudSyncDisabledError);
    expect(() => manager.client).toThrow(CloudSyncDisabledError);
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('lit le réglage auprès du serveur avant toute opération Cloud', async () => {
    const manager = new SupabaseSessionManager();
    await expect(manager.ensureEnabled()).resolves.toBe(false);
    await expect(manager.login('a@b.c', 'x')).rejects.toBeInstanceOf(CloudSyncDisabledError);
    expect(mockCreateClient).not.toHaveBeenCalled();
  });

  it('désactivé : la session Cloud enregistrée est effacée localement, sans requête réseau', async () => {
    const key = 'sb-test-tenant-auth-token';
    localStorage.setItem(key, '{"access_token":"ancien-jeton"}');
    localStorage.setItem('facturier_remembered_username', 'admin@test.local');
    const manager = new SupabaseSessionManager();
    manager.setEnabled(false);
    await manager.logout();
    expect(localStorage.getItem(key)).toBeNull();
    expect(localStorage.getItem('facturier_remembered_username')).toBe('admin@test.local');
    expect(mockCreateClient).not.toHaveBeenCalled();
  });
});
