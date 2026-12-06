import type Database from 'better-sqlite3';
import type { CloudMemberRole } from './cloudRole';

/**
 * Rôle local appliqué à partir du rôle Cloud normalisé (décision D-M6-4, 2026-12-06) : le Cloud fait foi, à la
 * connexion Cloud comme à l'enrôlement d'un poste.
 *
 * Garde-fou : le dernier administrateur actif de l'organisation sur ce poste n'est jamais rétrogradé par le Cloud
 * (un profil Cloud créé avec le rôle par défaut ne prive pas l'entreprise de son administrateur). Il reste
 * administrateur et `keptLastAdmin` le signale pour la trace d'audit.
 *
 * Module serveur uniquement (lit la base locale).
 */
export function resolveLocalRoleFromCloud(
  db: Database.Database,
  input: { userId: string; tenantId: string; currentRole: string | null | undefined; cloudRole: CloudMemberRole }
): { role: CloudMemberRole; keptLastAdmin: boolean } {
  const current = (input.currentRole || '').toLowerCase().trim();
  if (input.cloudRole === 'admin' || current !== 'admin') {
    return { role: input.cloudRole, keptLastAdmin: false };
  }
  const otherAdmins = (db.prepare(`
    SELECT COUNT(*) AS n FROM users
    WHERE tenant_id = ? AND id != ? AND LOWER(role) = 'admin' AND is_active = 1 AND deletedAt IS NULL
  `).get(input.tenantId, input.userId) as { n: number }).n;
  if (otherAdmins === 0) return { role: 'admin', keptLastAdmin: true };
  return { role: 'user', keptLastAdmin: false };
}
