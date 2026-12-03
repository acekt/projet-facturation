import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';
import { ensureSyncSchema } from '@/lib/sync/localSchema';
import db from '@/lib/db';

const {
  mockGetSession,
  mockGetSupabaseSession,
  mockCreateClient,
  mockGetUser,
} = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
  mockGetSupabaseSession: vi.fn(),
  mockCreateClient: vi.fn(),
  mockGetUser: vi.fn(),
}));

vi.mock('@/lib/api/auth', () => ({
  getSession: mockGetSession,
}));

vi.mock('@/lib/auth/supabaseSession', () => ({
  supabaseSession: {
    ensureEnabled: async () => true,
    client: {
      auth: {
        getSession: mockGetSupabaseSession,
      },
    },
  },
}));

vi.mock('@/lib/sync/TelemetryReporter', () => ({
  sendSyncTelemetry: vi.fn().mockResolvedValue('telemetry-run-1'),
}));

vi.mock('@/lib/sync/cloudMembers', () => ({
  processPendingMembers: vi.fn().mockResolvedValue({ done: 0, errors: [] }),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: mockCreateClient,
}));

import {
  syncWithCloud,
  resetCloudSyncLockForTests,
  SYNC_COOLDOWN_MS,
} from '@/lib/sync/CloudSyncService';
import { runCloudSync } from '@/app/actions/sync.actions';
import { setCloudSyncEnabled } from '@/lib/cloud/cloudSyncPreference';
import { CloudSyncRunner } from '@/components/cloud-sync-runner';
import { FallbackError } from '@/components/providers';
import {
  attemptAutoChunkReload,
  CHUNK_RELOAD_STORAGE_KEY,
  isChunkLoadError,
} from '@/components/error-boundary';
import { useStore } from '@/lib/store';

function buildMockSupabaseClient() {
  return {
    auth: {
      getUser: mockGetUser,
    },
    rpc: vi.fn().mockResolvedValue({ data: null, error: null }),
    from: (table: string) => {
      const chain: any = {
        select: () => chain,
        eq: () => chain,
        gt: () => chain,
        lte: () => chain,
        or: () => chain,
        order: () => chain,
        limit: () => Promise.resolve({ data: [], error: null }),
        upsert: () => Promise.resolve({ data: [], error: null }),
        delete: () => ({
          eq: () => ({
            in: () => Promise.resolve({ error: null }),
          }),
        }),
        maybeSingle: () => {
          if (table === 'profiles') {
            return Promise.resolve({
              data: { id: 'user-1', tenant_id: 'tenant-1', role: 'admin' },
              error: null,
            });
          }
          if (table === 'tenants') {
            return Promise.resolve({
              data: { id: 'tenant-1', name: 'Test SARL', status: 'active', license_expires_at: null },
              error: null,
            });
          }
          return Promise.resolve({ data: null, error: null });
        },
        then: (resolve: (val: { data: any[]; error: null }) => void) =>
          Promise.resolve({ data: [], error: null }).then(resolve),
      };
      return chain;
    },
  };
}

describe('CloudSync — Verrou Anti-Concurrence, Cooldown, Démarrage Différé & ChunkLoadError', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    ensureSyncSchema(db);
    resetCloudSyncLockForTests();
    // Désactivée par défaut sur un poste (réglage du 2026-11-23) : ces tests portent sur la synchronisation.
    setCloudSyncEnabled(true);
    window.sessionStorage.clear();
    delete (window as Window & { __facturierSyncRunnerActive?: boolean }).__facturierSyncRunnerActive;

    mockGetSession.mockResolvedValue({
      userId: 'user-1',
      role: 'admin',
      tenantId: 'tenant-1',
    });
    mockGetSupabaseSession.mockResolvedValue({
      data: { session: { access_token: 'jwt-valid-token' } },
    });
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'user-1', email: 'admin@test.ga' } },
      error: null,
    });
    mockCreateClient.mockImplementation(() => buildMockSupabaseClient());

    globalThis.fetch = vi.fn().mockResolvedValue({
      headers: { get: () => new Date().toUTCString() },
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    globalThis.fetch = originalFetch;
    useStore.setState({ user: null });
  });

  it('1. Verrou mutex : un appel concurrent à runCloudSync retourne immédiatement { status: "skipped", reason: "already_running" }', async () => {
    let releaseFirstSync!: () => void;
    mockGetUser.mockImplementation(
      () =>
        new Promise((resolve) => {
          releaseFirstSync = () =>
            resolve({
              data: { user: { id: 'user-1', email: 'admin@test.ga' } },
              error: null,
            });
        })
    );

    const firstPromise = runCloudSync('jwt-valid-token');
    // Laisse runCloudSync atteindre getUser() sans résoudre
    await vi.waitFor(() => {
      expect(typeof releaseFirstSync).toBe('function');
    });

    const t0 = Date.now();
    const concurrentResult = await runCloudSync('jwt-valid-token');
    const elapsedMs = Date.now() - t0;

    expect(elapsedMs).toBeLessThan(20);
    expect(concurrentResult.success).toBe(true);
    if (concurrentResult.success) {
      expect(concurrentResult.data.status).toBe('skipped');
      expect(concurrentResult.data.reason).toBe('already_running');
      expect(concurrentResult.data.pushed).toBe(0);
    }

    releaseFirstSync();
    const firstResult = await firstPromise;
    expect(firstResult.success).toBe(true);
    if (firstResult.success) {
      expect(firstResult.data.status).toBe('completed');
    }
    expect(mockCreateClient).toHaveBeenCalledTimes(1);
  });

  it('2. Cooldown 60s : un second appel rapproché est ignoré en 0 ms sauf si { force: true }', async () => {
    const first = await runCloudSync('jwt-valid-token');
    expect(first.success).toBe(true);
    if (first.success) {
      expect(first.data.status).toBe('completed');
    }
    expect(mockCreateClient).toHaveBeenCalledTimes(1);

    // Appel immédiat dans la fenêtre des 60 000 ms
    const second = await runCloudSync('jwt-valid-token');
    expect(second.success).toBe(true);
    if (second.success) {
      expect(second.data.status).toBe('skipped');
      expect(second.data.reason).toBe('cooldown');
    }
    // Ne doit ni ré-appeler getSession ni ré-initialiser Supabase
    expect(mockGetSession).toHaveBeenCalledTimes(1);
    expect(mockCreateClient).toHaveBeenCalledTimes(1);

    // Forçage manuel explicite via { force: true }
    const forced = await runCloudSync('jwt-valid-token', { force: true });
    expect(forced.success).toBe(true);
    if (forced.success) {
      expect(forced.data.status).toBe('completed');
    }
    expect(mockCreateClient).toHaveBeenCalledTimes(2);
  });

  it('3. syncWithCloud direct respecte également le cooldown de 60 000 ms et le verrou concurrent', async () => {
    expect(SYNC_COOLDOWN_MS).toBe(60_000);
    const first = await syncWithCloud('jwt-valid-token', { userId: 'user-1', localTenantId: 'tenant-1' });
    expect(first.status).toBe('completed');

    const second = await syncWithCloud('jwt-valid-token', { userId: 'user-1', localTenantId: 'tenant-1' });
    expect(second.status).toBe('skipped');
    expect(second.reason).toBe('cooldown');
  });

  it('4. CloudSyncRunner diffère strictement la première sync à 8000 ms (0 appel au montage)', async () => {
    vi.useFakeTimers();
    Object.defineProperty(window.navigator, 'onLine', { value: true, configurable: true });
    useStore.setState({
      user: {
        id: 'user-1',
        name: 'Admin Test',
        email: 'admin@test.ga',
        username: 'admin',
        role: 'admin',
        force_password_change: 0,
        tenant_id: 'tenant-1',
      },
    });

    render(React.createElement(CloudSyncRunner));

    // À 0 ms et à 7 999 ms : aucun appel déclenché pendant la compilation/hydratation initiale
    expect(mockGetSession).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(7999);
    });
    expect(mockGetSession).not.toHaveBeenCalled();

    // À 8 000 ms : le premier cycle démarre une seule fois
    await act(async () => {
      vi.advanceTimersByTime(1);
    });
    expect(mockGetSupabaseSession).toHaveBeenCalledTimes(1);
  });

  it('5. isChunkLoadError, attemptAutoChunkReload et FallbackError déclenchent window.location.reload sur ChunkLoadError', () => {
    const chunkErr = new Error('Loading chunk app/page failed (timeout)');
    chunkErr.name = 'ChunkLoadError';

    const dynamicImportErr = new Error('Failed to fetch dynamically imported module: /_next/static/chunks/app_page.js');
    const normalErr = new Error('Erreur métier SQLite');

    expect(isChunkLoadError(chunkErr)).toBe(true);
    expect(isChunkLoadError(dynamicImportErr)).toBe(true);
    expect(isChunkLoadError(normalErr)).toBe(false);

    const reloadSpy = vi.fn();
    Object.defineProperty(window, 'location', {
      value: { ...window.location, reload: reloadSpy },
      writable: true,
      configurable: true,
    });

    // Premier essai auto-reload : recharge et marque sessionStorage
    expect(attemptAutoChunkReload(chunkErr)).toBe(true);
    expect(window.sessionStorage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe('1');
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Deuxième essai auto-reload dans la même session : bloqué pour éviter une boucle infinie
    expect(attemptAutoChunkReload(chunkErr)).toBe(false);
    expect(reloadSpy).toHaveBeenCalledTimes(1);

    // Clic sur "Réessayer" dans FallbackError avec ChunkLoadError => appelle window.location.reload()
    const resetSpy = vi.fn();
    render(
      React.createElement(FallbackError, {
        error: chunkErr,
        resetErrorBoundary: resetSpy,
      })
    );

    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(reloadSpy).toHaveBeenCalledTimes(2);
    expect(resetSpy).not.toHaveBeenCalled();
    cleanup();

    // Clic sur "Réessayer" avec une erreur classique => appelle resetErrorBoundary() sans recharger
    render(
      React.createElement(FallbackError, {
        error: normalErr,
        resetErrorBoundary: resetSpy,
      })
    );
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(resetSpy).toHaveBeenCalledTimes(1);
    expect(reloadSpy).toHaveBeenCalledTimes(2);
  });
});
