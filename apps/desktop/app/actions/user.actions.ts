"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { UserRepository } from '@/lib/repositories/UserRepository';
import bcrypt from 'bcryptjs';
import { enqueueCloudMember } from '@/lib/sync/cloudMembers';
import { encryptSecret } from '@/lib/crypto/secretStore';
import { userCreateSchema, userUpdateSchema } from '@/lib/validations';
import type { UserResponse } from '@/lib/types/api';
import { z } from 'zod';
import type { ActionResponse } from '@/lib/types/api';
import { getErrorMessage } from '@/lib/utils/action-error';
import { Permissions } from '@/lib/permissions';
import { userQuotaRefusal } from '@/lib/api/license';

const SALT_ROUNDS = 10;

const isUniqueViolation = (error: unknown): boolean => {
  const err = error as { code?: string; message?: string };
  return err?.code === 'SQLITE_CONSTRAINT_UNIQUE' || Boolean(err?.message?.includes('UNIQUE constraint failed'));
};

/** Utilisateurs actifs de l'organisation, hors `excludeId` (quota de la formule, ADR-0105). */
function countActiveUsers(tf: { sql: string; params: unknown[] }, excludeId?: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) as count FROM users WHERE is_active = 1 AND deletedAt IS NULL AND id != ?${tf.sql}`)
    .get(excludeId ?? '', ...tf.params) as { count: number } | undefined;
  return row?.count ?? 0;
}

export async function getUsers(): Promise<ActionResponse<UserResponse[]>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.manageUsers(session.role)) return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const users = UserRepository.findAllActive(activeTenantId);
    const userResponses: UserResponse[] = users.map((user): UserResponse => ({
      id: user.id,
      name: user.name,
      email: user.email,
      username: user.username,
      role: user.role,
      is_active: user.is_active,
      force_password_change: user.force_password_change ?? 0,
      created_at: user.created_at,
      last_login_at: user.last_login_at || undefined,
      phone: String(user.phone || ''),
      deletedAt: user.deletedAt || undefined,
      tenant_id: user.tenant_id || undefined,
    }));

    return { success: true, data: userResponses };
  } catch (error) {
    console.error('[Action getUsers] Error:', error);
    return { success: false, error: 'La liste des utilisateurs est momentanément indisponible.' };
  }
}

export async function createUser(data: z.infer<typeof userCreateSchema>): Promise<ActionResponse<UserResponse>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.manageUsers(session.role)) return { success: false, error: 'Forbidden' };
    if (!session.userId) return { success: false, error: 'User ID manquant dans la session' };

    const validation = userCreateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const { name, email, role, password, phone, is_active, force_password_change } = validation.data;
    const username = validation.data.username || '';

    const cleanUsername = username.toLowerCase().trim();
    const cleanEmail = email?.toLowerCase().trim() || null;
    const cleanName = name.trim();
    const hashedPassword = await bcrypt.hash(password, SALT_ROUNDS);
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const forcePasswordChangeInt = force_password_change ? 1 : 0;

    if (is_active) {
      const refusal = userQuotaRefusal(activeTenantId, countActiveUsers(buildTenantFilter(activeTenantId)));
      if (refusal) return { success: false, error: refusal };
    }

    // Une adresse déjà utilisée par un compte supprimé (ADR-0106) : la recréer rouvre ce compte, avec le nom, le rôle
    // et le mot de passe saisis. Avant, elle était refusée à vie avec « existe déjà », alors que la liste ne montrait
    // aucun compte à cette adresse. L'historique de la personne reste rattaché au même compte.
    const tf = buildTenantFilter(activeTenantId);
    const deletedAccount = db
      .prepare(`SELECT id, created_at FROM users WHERE deletedAt IS NOT NULL AND (username = ? OR email = ?)${tf.sql}`)
      .get(cleanUsername, cleanEmail || cleanUsername, ...tf.params) as { id: string; created_at?: string } | undefined;
    const id = deletedAccount?.id ?? globalThis.crypto.randomUUID();

    try {
      if (deletedAccount) {
        db.prepare(`
          UPDATE users SET name = ?, email = ?, username = ?, password = ?, role = ?, is_active = ?,
                 force_password_change = ?, phone = ?, deletedAt = NULL WHERE id = ?${tf.sql}
        `).run(cleanName, cleanEmail || '', cleanUsername, hashedPassword, role, is_active ? 1 : 0, forcePasswordChangeInt, phone?.trim() || null, id, ...tf.params);
      } else UserRepository.create({
        id,
        name: cleanName,
        email: cleanEmail || '',
        username: cleanUsername,
        password: hashedPassword,
        role: role,
        is_active: is_active ? 1 : 0,
        force_password_change: forcePasswordChangeInt,
        created_by: session.userId,
        phone: phone || undefined,
        tenant_id: activeTenantId,
      });
    } catch (error: unknown) {
      const err = error as { code?: string; message?: string };
      if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.message?.includes('UNIQUE constraint failed')) {
        return { success: false, error: 'Un utilisateur avec cet e-mail ou identifiant existe déjà.', details: { email: ['Cette adresse e-mail est déjà utilisée.'] } };
      }
      throw error;
    }

    // Compte Cloud mis en file : créé dès qu'une connexion + session admin Cloud sont disponibles.
    try {
      enqueueCloudMember({ email: cleanEmail || cleanUsername, password, name: cleanName, phone: phone || null, role });
    } catch (e) {
      console.warn('[Action createUser] File Cloud indisponible:', (e as Error)?.message);
    }

    logAudit('CREATE', 'user', id, `${deletedAccount ? 'Compte supprimé rouvert' : 'Nouvel utilisateur créé'}: ${cleanUsername} (${role})`, session.userId, session.name || session.username || null, activeTenantId);

    const userResponse: UserResponse = {
      id,
      name: cleanName,
      email: cleanEmail || '',
      username: cleanUsername as string,
      role,
      is_active: is_active ? 1 : 0,
      force_password_change: forcePasswordChangeInt,
      created_at: deletedAccount?.created_at ?? new Date().toISOString(),
      phone: phone || '',
      tenant_id: activeTenantId || undefined,
    };

    return { success: true, data: userResponse };
  } catch (error: unknown) {
    console.error('[Action createUser] Error:', error);
    const err = error as { code?: string; message?: string };
    if (err.code === 'SQLITE_CONSTRAINT_UNIQUE' || err.message?.includes('UNIQUE constraint failed')) {
      return { success: false, error: 'Un utilisateur avec cet e-mail ou identifiant existe déjà.', details: { email: ['Cette adresse e-mail est déjà utilisée.'] } };
    }
    return { success: false, error: getErrorMessage(error, "L'utilisateur n'a pas pu être créé.") };
  }
}

export async function updateUser(id: string, data: z.infer<typeof userUpdateSchema>): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.manageUsers(session.role)) return { success: false, error: 'Forbidden' };
    if (!session.userId) return { success: false, error: 'User ID manquant dans la session' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const targetUser = db.prepare(`SELECT id, name, email, role, is_active FROM users WHERE id = ?${tf.sql}`).get(id, ...tf.params) as { id: string; name?: string; email?: string; role?: string; is_active?: number } | undefined;
    if (!targetUser) return { success: false, error: 'User not found' };

    const validation = userUpdateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const { name, email, role, is_active, password, phone, force_password_change } = validation.data;

    // Tous les refus AVANT la moindre écriture (audit 28/12) : auparavant, « désactiver son propre compte » était
    // refusé après avoir déjà modifié le nom, le rôle ou le mot de passe.
    if (id === session.userId && role && role !== 'admin') {
      return { success: false, error: 'Impossible de rétrograder votre propre rôle administrateur' };
    }
    if (id === session.userId && is_active === false) {
      return { success: false, error: 'Impossible de désactiver votre propre compte' };
    }

    // Protection du dernier administrateur actif de l'entreprise
    const isCurrentlyActiveAdmin = targetUser.role === 'admin' && targetUser.is_active !== 0;
    const isBeingDemotedOrDisabled =
      (role !== undefined && role !== 'admin') ||
      is_active === false;

    if (isCurrentlyActiveAdmin && isBeingDemotedOrDisabled) {
      const otherAdmins = db
        .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND is_active = 1 AND deletedAt IS NULL AND id != ?${tf.sql}`)
        .get(id, ...tf.params) as { count: number };
      if ((otherAdmins?.count || 0) === 0) {
        return {
          success: false,
          error: "Action refusée : impossible de rétrograder ou désactiver le dernier administrateur actif de l'entreprise.",
        };
      }
    }

    // Quota de la formule (ADR-0105) : réactiver un compte occupe une place.
    if (is_active && targetUser.is_active === 0) {
      const refusal = userQuotaRefusal(activeTenantId, countActiveUsers(tf, id));
      if (refusal) return { success: false, error: refusal };
    }

    const hashedPassword = password && password !== '' ? await bcrypt.hash(password, SALT_ROUNDS) : null;

    try {
      db.transaction(() => {
        if (hashedPassword) {
          // Son propre mot de passe, choisi par soi-même : pas de changement obligatoire à la prochaine connexion.
          const shouldForceChange = id === session.userId ? 0 : (force_password_change ?? true) ? 1 : 0;
          db.prepare('UPDATE users SET password = ?, force_password_change = ? WHERE id = ?').run(hashedPassword, shouldForceChange, id);
          const targetEmail = (email || targetUser.email || '').toLowerCase().trim();
          if (targetEmail) {
            try {
              db.prepare('UPDATE pending_cloud_members SET password = ? WHERE email = ?').run(encryptSecret(password as string), targetEmail);
            } catch {
              // file Cloud absente sur ce poste : rien à mettre à jour
            }
          }
        } else if (force_password_change !== undefined && force_password_change !== null) {
          db.prepare('UPDATE users SET force_password_change = ? WHERE id = ?').run(force_password_change ? 1 : 0, id);
        }

        // Seuls les champs transmis sont écrits (ADR-0106) : désactiver un compte effaçait son téléphone.
        const fields: Array<[string, unknown]> = [];
        if (name !== undefined) fields.push(['name', name.trim()]);
        if (role !== undefined) fields.push(['role', role]);
        if (email) fields.push(['email', email.toLowerCase().trim()]);
        if (phone !== undefined) fields.push(['phone', phone?.trim() || null]);
        if (fields.length > 0) {
          db.prepare(`UPDATE users SET ${fields.map(([column]) => `${column} = ?`).join(', ')} WHERE id = ?`).run(...fields.map(([, value]) => value), id);
        }

        if (is_active !== undefined && is_active !== null) {
          if (is_active) {
            db.prepare('UPDATE users SET is_active = 1, deletedAt = NULL WHERE id = ?').run(id);
          } else {
            db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(id);
          }
        }
      })();
    } catch (error: unknown) {
      if (isUniqueViolation(error)) {
        return { success: false, error: 'Un utilisateur avec cet e-mail ou identifiant existe déjà.', details: { email: ['Cette adresse e-mail est déjà utilisée.'] } };
      }
      throw error;
    }

    // Lot L8 (ADR-0101, T6) : le journal garde l'ancien et le nouveau rôle, et le changement d'activation.
    const roleLabel = (r?: string | null) => (r === 'admin' ? 'Administrateur' : r === 'user' ? 'Opérateur' : String(r ?? 'inconnu'));
    const changes: string[] = [];
    if (role !== undefined && role !== targetUser.role) {
      changes.push(`rôle : ${roleLabel(targetUser.role)} → ${roleLabel(role)}`);
    }
    if (typeof is_active === 'boolean' && (is_active ? 1 : 0) !== (targetUser.is_active === 0 ? 0 : 1)) {
      changes.push(is_active ? 'compte réactivé' : 'compte désactivé');
    }
    if (password && password !== '') changes.push('mot de passe réinitialisé');
    const changeSuffix = changes.length > 0 ? ` (${changes.join(' ; ')})` : '';
    logAudit('UPDATE', 'user', id, `Utilisateur mis à jour: ${name || targetUser.name || targetUser.email || id}${changeSuffix}`, session.userId, session.name || session.username || null, activeTenantId);
    return { success: true, data: true };
  } catch (error) {
    console.error('[Action updateUser] Error:', error);
    return { success: false, error: getErrorMessage(error, "Impossible de mettre à jour l'utilisateur.") };
  }
}

export async function deleteUser(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.manageUsers(session.role)) return { success: false, error: 'Forbidden' };
    if (!session.userId) return { success: false, error: 'User ID manquant dans la session' };

    if (id === session.userId) {
      return { success: false, error: 'Impossible de supprimer votre propre compte' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const targetUser = db.prepare(`SELECT id, name, username, email, role, is_active FROM users WHERE id = ?${tf.sql}`).get(id, ...tf.params) as { id: string; name?: string; username?: string; email?: string; role?: string; is_active?: number } | undefined;
    if (!targetUser) return { success: false, error: 'User not found' };

    if (targetUser.role === 'admin' && targetUser.is_active !== 0) {
      const otherAdmins = db
        .prepare(`SELECT COUNT(*) as count FROM users WHERE role = 'admin' AND is_active = 1 AND deletedAt IS NULL AND id != ?${tf.sql}`)
        .get(id, ...tf.params) as { count: number };
      if ((otherAdmins?.count || 0) === 0) {
        return {
          success: false,
          error: "Action refusée : impossible de supprimer le dernier administrateur actif de l'entreprise.",
        };
      }
    }

    db.prepare('UPDATE users SET is_active = 0, deletedAt = CURRENT_TIMESTAMP WHERE id = ?').run(id);
    logAudit('DELETE', 'user', id, `Utilisateur supprimé: ${targetUser?.name || targetUser?.username || targetUser?.email || id}`, session.userId, session.name || session.username || null, activeTenantId);

    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteUser] Error:', error);
    return { success: false, error: "L'utilisateur n'a pas pu être supprimé." };
  }
}
