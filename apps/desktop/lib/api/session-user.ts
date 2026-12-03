/**
 * Relecture de l'utilisateur d'une session (correction AUTH-01, lot L2, ADR-0099).
 *
 * Même principe que le délai d'inactivité (`session-activity.ts`) : ce module ne dépend PAS de la base, car
 * `getSession` est aussi importé par `proxy.ts`. `lib/db.ts` enregistre au démarrage un « résolveur » qui lit
 * l'utilisateur en base ; `getSession` l'utilise pour que la désactivation, la suppression ou le changement de
 * rôle d'un utilisateur s'appliquent dès l'action suivante.
 *
 * Le registre est partagé dans le processus (`globalThis`), car Next peut charger ce module dans plusieurs
 * paquets (proxy, rendu, actions).
 */

export interface SessionUserRow {
  role?: string | null;
  tenant_id?: string | null;
  is_active?: number | boolean | null;
  deletedAt?: string | null;
}

type Resolver = (userId: string) => SessionUserRow | undefined;
type Store = { resolver: Resolver | null };

const GLOBAL_KEY = '__facturierSessionUser';

function store(): Store {
  const g = globalThis as unknown as Record<string, Store | undefined>;
  if (!g[GLOBAL_KEY]) g[GLOBAL_KEY] = { resolver: null };
  return g[GLOBAL_KEY]!;
}

export function registerSessionUserResolver(resolver: Resolver): void {
  store().resolver = resolver;
}

/** `undefined` si aucun résolveur n'est enregistré (base non chargée dans ce processus). */
export function getSessionUserResolver(): Resolver | null {
  return store().resolver;
}

/** Réservé aux tests. */
export function resetSessionUserResolverForTests(): void {
  store().resolver = null;
}
