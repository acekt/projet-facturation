"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { Permissions } from '@/lib/permissions';
import type { ActionResponse } from '@/lib/types/api';
import {
  cancelPendingRestore,
  dismissRestoreResult,
  inspectBackup,
  listRestorableBackups,
  markRestoreResultAudited,
  readRestoreStatus,
  scheduleRestore,
  type BackupInspection,
  type RestoreStatus,
} from '@/lib/restore';
import { createVerifiedBackup, listBackups, resolveBackupDir, type BackupMetadata } from '@/lib/backup';
import { RESTORE_CONFIRMATION_WORD } from '@/lib/restore-shared';

/**
 * Restauration d'une sauvegarde depuis Paramètres > Protection des données (ADR-0105, lot D). Administrateur seulement.
 * Le mot « RESTAURER » doit être saisi : la base courante est remplacée au redémarrage.
 */

const FORBIDDEN = 'Seul un administrateur peut restaurer une sauvegarde.';

async function adminContext() {
  const session = await getSession();
  if (!session || !session.userId) return { error: 'Non authentifié' as const };
  if (!Permissions.restoreBackup(session.role)) return { error: FORBIDDEN };
  const tenantId = resolveActiveTenantId(session.userId, session.tenantId) ?? null;
  return { session, tenantId };
}

type BackupListItem = Omit<BackupMetadata, 'filepath'>;

export async function getBackupsForRestoreAction(): Promise<ActionResponse<{ backups: BackupListItem[]; status: RestoreStatus }>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    const status = readRestoreStatus();
    // Le compte rendu d'une restauration appliquée est inscrit une fois dans le journal de la base restaurée.
    if (status.lastResult && !status.lastResult.audited) {
      const r = status.lastResult;
      logAudit(
        r.status === 'success' ? 'RESTORE' : 'RESTORE_FAILED',
        'system',
        null,
        r.status === 'success'
          ? `Sauvegarde restaurée : ${r.sourceName} (base précédente conservée, sauvegarde de sécurité faite avant)`
          : `Restauration refusée au démarrage : ${r.error ?? 'motif inconnu'} (${r.sourceName})`,
        r.requestedBy,
        r.requestedByName ?? null,
        r.tenantId ?? ctx.tenantId,
      );
      markRestoreResultAudited();
    }
    const backups = listRestorableBackups().map(({ filepath: _f, ...rest }) => rest);
    return { success: true, data: { backups, status } };
  } catch (error) {
    console.error('[Action getBackupsForRestoreAction] Error:', error);
    return { success: false, error: 'Impossible de lire les sauvegardes.' };
  }
}

export async function inspectBackupAction(filename: string): Promise<ActionResponse<BackupInspection>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    const inspection = inspectBackup(filename, ctx.tenantId);
    if (!inspection) return { success: false, error: 'Sauvegarde introuvable dans le dossier des sauvegardes.' };
    return { success: true, data: inspection };
  } catch (error) {
    console.error('[Action inspectBackupAction] Error:', error);
    return { success: false, error: 'Impossible de vérifier cette sauvegarde.' };
  }
}

export async function scheduleRestoreAction(filename: string, confirmation: string): Promise<ActionResponse<{ safetyBackup: string }>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    if ((confirmation || '').trim().toUpperCase() !== RESTORE_CONFIRMATION_WORD) {
      return { success: false, error: `Saisissez « ${RESTORE_CONFIRMATION_WORD} » pour confirmer.` };
    }
    const res = await scheduleRestore(filename, {
      userId: ctx.session.userId as string,
      name: ctx.session.name || ctx.session.username || null,
      tenantId: ctx.tenantId,
    });
    if (!res.ok) return { success: false, error: res.error };
    logAudit(
      'RESTORE_REQUESTED',
      'system',
      null,
      `Restauration demandée : ${filename} (appliquée au prochain démarrage ; sauvegarde de sécurité faite)`,
      ctx.session.userId as string,
      ctx.session.name || ctx.session.username || null,
      ctx.tenantId,
    );
    return { success: true, data: { safetyBackup: res.safetyBackup.split(/[\\/]/).pop() as string } };
  } catch (error) {
    console.error('[Action scheduleRestoreAction] Error:', error);
    return { success: false, error: 'Impossible de préparer la restauration.' };
  }
}

export async function cancelRestoreAction(): Promise<ActionResponse<boolean>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    const cancelled = cancelPendingRestore();
    if (cancelled) {
      logAudit('RESTORE_CANCELLED', 'system', null, 'Restauration en attente annulée', ctx.session.userId as string, ctx.session.name || ctx.session.username || null, ctx.tenantId);
    }
    return { success: true, data: cancelled };
  } catch (error) {
    console.error('[Action cancelRestoreAction] Error:', error);
    return { success: false, error: "Impossible d'annuler la restauration." };
  }
}

export async function dismissRestoreResultAction(): Promise<ActionResponse<boolean>> {
  const ctx = await adminContext();
  if ('error' in ctx) return { success: false, error: ctx.error as string };
  dismissRestoreResult();
  return { success: true, data: true };
}

/**
 * Sauvegarde vérifiée avant l'installation d'une nouvelle version (ADR-0109). Tout compte connecté peut lancer une mise à
 * jour : la copie est donc faite pour lui aussi. Sans session (écran de connexion), rien n'est fait.
 */
export async function createBackupBeforeUpdateAction(): Promise<ActionResponse<{ filename: string }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Non authentifié' };
    const filename = await backupNow('avant-mise-a-jour');
    logAudit('BACKUP', 'system', null, `Sauvegarde avant mise à jour : ${filename}`, session.userId, session.name || session.username || null, resolveActiveTenantId(session.userId, session.tenantId) ?? null);
    return { success: true, data: { filename } };
  } catch (error) {
    console.error('[Action createBackupBeforeUpdateAction] Error:', error);
    return { success: false, error: `Sauvegarde impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}` };
  }
}

/** La rotation garde au moins 7 sauvegardes et n'efface rien de ce qui existe déjà au-delà de ce nombre + 1. */
async function backupNow(label: string): Promise<string> {
  const dir = resolveBackupDir();
  const file = await createVerifiedBackup(dir, label, Math.max(7, listBackups(dir).length + 1));
  return file.split(/[\\/]/).pop() as string;
}

/** Sauvegarde manuelle immédiate (avant une opération risquée), vérifiée comme la sauvegarde quotidienne. */
export async function createManualBackupAction(): Promise<ActionResponse<{ filename: string }>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    const filename = await backupNow('manual');
    logAudit('BACKUP', 'system', null, `Sauvegarde manuelle créée : ${filename}`, ctx.session.userId as string, ctx.session.name || ctx.session.username || null, ctx.tenantId);
    return { success: true, data: { filename } };
  } catch (error) {
    console.error('[Action createManualBackupAction] Error:', error);
    return { success: false, error: `Sauvegarde impossible : ${error instanceof Error ? error.message : 'erreur inconnue'}` };
  }
}
