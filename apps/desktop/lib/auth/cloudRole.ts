/**
 * Normalisation UNIQUE du rôle d'entreprise lu dans le profil Cloud (`public.profiles.role`), décision D-M6-1
 * (2026-12-06). Utilisée par la connexion Cloud, l'enrôlement d'un poste, la synchronisation et l'écran de connexion.
 *
 *  - `admin`                        → `admin`
 *  - `user`, `operator`, `operateur` → `user` (anciennes orthographes lues comme opérateur, jamais réécrites)
 *  - `superadmin`, `super_admin`     → aucun rôle d'entreprise (administrateur plateforme : Web Hub seulement)
 *  - vide, NULL ou inconnu           → aucun rôle : accès refusé, jamais de droit implicite
 *
 * La valeur normalisée ne modifie jamais le profil distant. Le rôle n'est lu que dans `profiles` (colonne que
 * l'utilisateur ne peut pas modifier, F3), jamais dans `user_metadata`, que l'utilisateur modifie librement.
 *
 * Module sans dépendance serveur : importable par l'écran de connexion comme par les actions serveur.
 */
export type CloudMemberRole = 'admin' | 'user';

const clean = (raw: unknown) => (typeof raw === 'string' ? raw.trim().toLowerCase() : '');

export function normalizeCloudRole(raw: unknown): CloudMemberRole | null {
  const role = clean(raw);
  if (role === 'admin') return 'admin';
  if (role === 'user' || role === 'operator' || role === 'operateur') return 'user';
  return null;
}

/** Rôle d'administrateur plateforme posé dans `profiles.role` : refusé sur le desktop, avec un message dédié. */
export function isPlatformAdminRoleName(raw: unknown): boolean {
  const role = clean(raw);
  return role === 'superadmin' || role === 'super_admin';
}

export const UNRECOGNIZED_CLOUD_ROLE_ERROR =
  "Rôle Cloud non reconnu : ce compte n'a aucun accès. Contactez l'administrateur de votre entreprise.";
