/**
 * Délai d'inactivité de session (Paramètres > Protection des données, `settings.sessionTimeout`, en minutes ; 0 = jamais).
 * Lot 1 de la mission 09 (C1) : le réglage était enregistré mais appliqué nulle part.
 *
 * - Ce module ne dépend PAS de la base : il est utilisé par `getSession`, donc aussi par `proxy.ts`.
 *   Le délai est fourni par un « résolveur » que `lib/db.ts` enregistre au démarrage.
 * - Le registre d'activité est partagé dans le processus (`globalThis`), car Next peut charger ce module
 *   dans plusieurs paquets (proxy, rendu, actions).
 * - Seule une ACTIVITÉ RÉELLE de l'utilisateur rafraîchit la session (`touchSessionActivity`, appelée par
 *   l'interface), jamais les appels de fond (synchronisation, rechargement de données).
 */

type ActivityStore = {
  lastActivity: Map<string, number>;
  resolveTimeoutMinutes: (() => number | null) | null;
};

const GLOBAL_KEY = '__facturierSessionActivity';

function store(): ActivityStore {
  const g = globalThis as unknown as Record<string, ActivityStore | undefined>;
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = { lastActivity: new Map(), resolveTimeoutMinutes: null };
  return g[GLOBAL_KEY]!;
}

/** Marge accordée à l'interface, qui ne signale l'activité qu'une fois par minute au plus. */
export const IDLE_GRACE_MS = 90_000;

/** Clé d'une session : un utilisateur et l'échéance de son cookie (unique à chaque connexion). */
export function sessionActivityKey(session: { userId?: string; exp?: number } | null | undefined): string | null {
  if (!session || !session.userId || typeof session.exp !== 'number') return null;
  return `${session.userId}:${session.exp}`;
}

export function registerIdleTimeoutResolver(resolver: () => number | null): void {
  store().resolveTimeoutMinutes = resolver;
}

/** Délai d'inactivité en minutes ; null ou 0 = pas de délai. */
export function getIdleTimeoutMinutes(): number | null {
  const resolver = store().resolveTimeoutMinutes;
  if (!resolver) return null;
  try {
    const value = resolver();
    return typeof value === 'number' && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/**
 * Vrai si la session a dépassé le délai d'inactivité. Première rencontre (connexion, redémarrage du
 * serveur) : l'activité est initialisée à maintenant.
 */
export function isSessionIdle(key: string | null, now: number = Date.now()): boolean {
  if (!key) return false;
  const timeout = getIdleTimeoutMinutes();
  if (!timeout) return false;
  const activity = store().lastActivity;
  const last = activity.get(key);
  if (last === undefined) {
    activity.set(key, now);
    return false;
  }
  if (now - last > timeout * 60_000 + IDLE_GRACE_MS) {
    activity.delete(key);
    return true;
  }
  return false;
}

export function touchSession(key: string | null, now: number = Date.now()): void {
  if (key) store().lastActivity.set(key, now);
}

export function forgetSession(key: string | null): void {
  if (key) store().lastActivity.delete(key);
}

/** Réservé aux tests. */
export function resetSessionActivityForTests(): void {
  const s = store();
  s.lastActivity.clear();
  s.resolveTimeoutMinutes = null;
}
