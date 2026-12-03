import { createClient, type SupabaseClient, type Session, type User } from '@supabase/supabase-js';
import { getCloudSyncPreference } from '@/app/actions/cloud-preference.actions';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';

/** Délai maximal accordé à la révocation réseau lors de la déconnexion. */
const SIGN_OUT_TIMEOUT_MS = 2_000;

/** Erreur levée quand une opération Cloud est demandée alors que la synchronisation est désactivée. */
export class CloudSyncDisabledError extends Error {
  constructor() {
    super('Synchronisation Cloud désactivée sur ce poste.');
    this.name = 'CloudSyncDisabledError';
  }
}

/** Préfixe de la clé de stockage par défaut d'auth-js : `sb-<référence du projet>-auth-token`. */
function defaultStorageKey(): string | null {
  try {
    return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`;
  } catch {
    return null;
  }
}

/**
 * Client Supabase autonome pour l'application Desktop.
 * Remplace l'ancien SupabaseConnector lié au moteur PowerSync (Lot G / Z4).
 *
 * Réglage « Synchronisation Cloud » du poste (2026-11-23) : le client Supabase n'est créé QUE lorsque le
 * réglage est actif. Créé au chargement du module, il pouvait rafraîchir de lui-même une session enregistrée
 * et donc contacter Supabase alors que l'utilisateur ne l'avait pas demandé.
 */
export class SupabaseSessionManager {
  private _client: SupabaseClient | null = null;
  private currentSession: Session | null = null;
  private listeners = new Set<(session: Session | null) => void>();
  private initialized = false;
  /** null tant que le réglage du poste n'a pas été lu. */
  private enabledState: boolean | null = null;
  private preferenceRequest: Promise<boolean> | null = null;

  /** Client Supabase. Lève `CloudSyncDisabledError` si la synchronisation Cloud est désactivée. */
  get client(): SupabaseClient {
    if (this.enabledState !== true) throw new CloudSyncDisabledError();
    if (!this._client) {
      this._client = createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: true } });
      this.attachListeners(this._client);
    }
    return this._client;
  }

  private attachListeners(client: SupabaseClient) {
    if (typeof window === 'undefined') return;
    client.auth.onAuthStateChange((_event, session) => {
      this.currentSession = session;
      this.listeners.forEach((cb) => cb(session));
    });
    client.auth.getSession().then(({ data }) => {
      this.currentSession = data.session;
      this.initialized = true;
      this.listeners.forEach((cb) => cb(data.session));
    });
  }

  /** Vrai si la synchronisation Cloud est active sur ce poste (réglage déjà lu). */
  get enabled(): boolean {
    return this.enabledState === true;
  }

  /**
   * Applique le réglage du poste. Désactivé : la session Cloud enregistrée est effacée localement,
   * sans aucune requête réseau.
   */
  setEnabled(enabled: boolean): void {
    this.enabledState = enabled;
    this.preferenceRequest = Promise.resolve(enabled);
    if (!enabled) {
      if (this._client) {
        this._client.auth.stopAutoRefresh().catch(() => {});
        this._client = null;
      }
      this.clearPersistedSession();
      this.currentSession = null;
      this.listeners.forEach((cb) => cb(null));
    }
  }

  /** Lit (une seule fois) le réglage du poste auprès du serveur local, puis l'applique. */
  async ensureEnabled(): Promise<boolean> {
    if (this.enabledState !== null) return this.enabledState;
    if (!this.preferenceRequest) {
      this.preferenceRequest = getCloudSyncPreference()
        .then((res) => Boolean(res.success && res.data?.enabled))
        .catch(() => false)
        .then((enabled) => {
          if (this.enabledState === null) this.setEnabled(enabled);
          return this.enabledState === true;
        });
    }
    return this.preferenceRequest;
  }

  get session(): Session | null {
    return this.currentSession;
  }

  get user(): User | null {
    return this.currentSession?.user ?? null;
  }

  get isAuthenticated(): boolean {
    return this.enabled && !!this.currentSession;
  }

  get isReady(): boolean {
    return this.initialized;
  }

  async login(email: string, password: string) {
    if (!(await this.ensureEnabled())) throw new CloudSyncDisabledError();
    const { data, error } = await this.client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.currentSession = data.session;
    this.listeners.forEach((cb) => cb(data.session));
    return data;
  }

  /**
   * Déconnexion Cloud bornée dans le temps.
   * auth-js n'efface la session persistée qu'APRÈS la requête réseau `/logout`,
   * qui n'a pas de délai maximal : sur un réseau lent, la déconnexion restait bloquée.
   * Au-delà de `timeoutMs` (ou en cas d'erreur), la session est effacée localement :
   * le jeton Cloud ne doit jamais survivre à une déconnexion sur ce poste.
   * Synchronisation Cloud désactivée : effacement local uniquement, aucune requête réseau.
   */
  async logout(timeoutMs = SIGN_OUT_TIMEOUT_MS): Promise<void> {
    if (!this.enabled) {
      this.clearPersistedSession();
      this.currentSession = null;
      this.listeners.forEach((cb) => cb(null));
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    const signOut = this.client.auth
      .signOut()
      .then(({ error }) => {
        if (error) {
          console.warn('[SupabaseSession] Erreur lors de la déconnexion Supabase:', error.message);
          return false;
        }
        return true;
      })
      .catch((e: unknown) => {
        console.warn('[SupabaseSession] Échec de la déconnexion Supabase:', e);
        return false;
      });
    const timeout = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });

    const signedOut = await Promise.race([signOut, timeout]);
    if (timer) clearTimeout(timer);
    if (!signedOut) this.clearPersistedSession();

    this.currentSession = null;
    this.listeners.forEach((cb) => cb(null));
  }

  /** Efface la session Supabase persistée (jeton, utilisateur, vérificateurs PKCE), sans requête réseau. */
  private clearPersistedSession(): void {
    if (typeof window === 'undefined') return;
    try {
      // Empêche un rafraîchissement automatique de réécrire le jeton après l'effacement
      if (this._client) this._client.auth.stopAutoRefresh().catch(() => {});
      const storageKey =
        (this._client?.auth as unknown as { storageKey?: string } | undefined)?.storageKey ?? defaultStorageKey();
      if (!storageKey) return;
      for (let i = window.localStorage.length - 1; i >= 0; i--) {
        const key = window.localStorage.key(i);
        if (key && key.startsWith(storageKey)) window.localStorage.removeItem(key);
      }
    } catch (e) {
      console.warn('[SupabaseSession] Effacement local de la session impossible:', e);
    }
  }

  onSessionChange(cb: (session: Session | null) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
}

export const supabaseSession = new SupabaseSessionManager();
