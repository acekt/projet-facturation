/**
 * Déconnexion Cloud bornée dans le temps (lib/auth/supabaseSession.ts).
 * auth-js n'efface la session persistée qu'après la requête réseau /logout :
 * sur un réseau lent, la déconnexion ne doit ni bloquer, ni laisser le jeton en place.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const STORAGE_KEY = 'sb-test-auth-token';

const authMock = {
  storageKey: STORAGE_KEY,
  signOut: vi.fn(),
  stopAutoRefresh: vi.fn(() => Promise.resolve()),
  onAuthStateChange: vi.fn(),
  getSession: vi.fn(() => Promise.resolve({ data: { session: null } })),
};

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({ auth: authMock }),
}));

function seedPersistedSession() {
  localStorage.setItem(STORAGE_KEY, '{"access_token":"jeton"}');
  localStorage.setItem(`${STORAGE_KEY}-user`, '{"id":"u1"}');
  localStorage.setItem(`${STORAGE_KEY}-code-verifier`, 'verif');
  localStorage.setItem('facturier_remembered_username', 'admin@test.local');
}

describe('supabaseSession.logout — délai borné', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    authMock.signOut.mockReset();
    authMock.stopAutoRefresh.mockClear();
    seedPersistedSession();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('rend la main après le délai et efface la session locale si le réseau ne répond pas', async () => {
    authMock.signOut.mockReturnValue(new Promise(() => {})); // requête /logout bloquée
    const { SupabaseSessionManager } = await import('@/lib/auth/supabaseSession');
    const manager = new SupabaseSessionManager();
    manager.setEnabled(true); // déconnexion Cloud : synchronisation activée sur ce poste
    const listener = vi.fn();
    manager.onSessionChange(listener);

    let done = false;
    const pending = manager.logout(2000).then(() => { done = true; });

    await vi.advanceTimersByTimeAsync(1999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(done).toBe(true);
    expect(authMock.stopAutoRefresh).toHaveBeenCalled();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
    expect(localStorage.getItem(`${STORAGE_KEY}-user`)).toBeNull();
    expect(localStorage.getItem(`${STORAGE_KEY}-code-verifier`)).toBeNull();
    // Les autres clés de l'application ne sont pas touchées
    expect(localStorage.getItem('facturier_remembered_username')).toBe('admin@test.local');
    expect(manager.session).toBeNull();
    expect(listener).toHaveBeenCalledWith(null);
  });

  it('efface aussi la session locale quand signOut renvoie une erreur', async () => {
    authMock.signOut.mockResolvedValue({ error: { message: 'Failed to fetch' } });
    const { SupabaseSessionManager } = await import('@/lib/auth/supabaseSession');
    const manager = new SupabaseSessionManager();
    manager.setEnabled(true); // déconnexion Cloud : synchronisation activée sur ce poste

    await manager.logout(2000);

    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('laisse auth-js gérer le nettoyage quand la révocation réussit', async () => {
    authMock.signOut.mockResolvedValue({ error: null });
    const { SupabaseSessionManager } = await import('@/lib/auth/supabaseSession');
    const manager = new SupabaseSessionManager();
    manager.setEnabled(true); // déconnexion Cloud : synchronisation activée sur ce poste

    await manager.logout(2000);

    expect(authMock.stopAutoRefresh).not.toHaveBeenCalled();
    // Le mock ne supprime rien : seule auth-js efface, la clé est donc encore là
    expect(localStorage.getItem(STORAGE_KEY)).not.toBeNull();
  });
});
