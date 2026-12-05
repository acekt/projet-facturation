import { ownershipScope, type AppRole } from '@/lib/permissions';

/**
 * Traduction SQL de la règle « administrateur, ou auteur » (E2), lue dans `lib/permissions.ts`.
 * Remplace les tests `role !== 'admin'` dispersés dans les dépôts : un rôle vide, NULL, inconnu ou hérité,
 * ou un identifiant absent, ne lève plus le filtre — il ne donne accès à AUCUNE ligne.
 *
 * `column` est un nom de colonne écrit dans le code (jamais une valeur venue du client).
 */
const SAFE_COLUMN = /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/;

export function buildOwnershipFilter(
  role: AppRole,
  userId: unknown,
  column = 'created_by'
): { sql: string; params: unknown[] } {
  if (!SAFE_COLUMN.test(column)) throw new Error(`Colonne de propriété invalide : ${column}`);
  const scope = ownershipScope(role, userId);
  if (scope.kind === 'all') return { sql: '', params: [] };
  if (scope.kind === 'own') return { sql: ` AND ${column} = ?`, params: [scope.userId] };
  return { sql: ' AND 0', params: [] };
}

/**
 * Variante des dépôts de documents : appelés SANS utilisateur ni rôle (les deux `undefined`), ils font une lecture
 * d'équipe dans l'organisation (consultation, ADR-0097). Dès qu'un utilisateur OU un rôle est fourni, la règle de
 * propriété s'applique, sans exception pour un rôle vide ou inconnu.
 */
export function buildDocumentOwnershipFilter(
  userId: string | undefined,
  role: AppRole,
  column = 'created_by'
): { sql: string; params: unknown[] } {
  if (userId === undefined && role === undefined) return { sql: '', params: [] };
  return buildOwnershipFilter(role, userId, column);
}
