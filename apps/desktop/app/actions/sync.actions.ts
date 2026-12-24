"use server";

import bcrypt from 'bcryptjs';
import db from '@/lib/db';
import { getSession } from '@/lib/api/auth';
import {
  getActionSyncLockState,
  getCloudSyncLockState,
  getCloudSyncStatus,
  provisionCloudAccount,
  recordSyncOutcome,
  SYNC_COOLDOWN_MS,
  type CloudSyncStatus,
  syncWithCloud,
  type SyncReport,
} from '@/lib/sync/CloudSyncService';
import type { ActionResponse } from '@/lib/types/api';
import { isCloudSyncEnabled } from '@/lib/cloud/cloudSyncPreference';
import { getErrorMessage } from '@/lib/utils/action-error';
import { Permissions } from '@/lib/permissions';

// Verrou anti-concurrence et cooldown serveur (synchronisés avec globalThis)
let isSyncRunning = false;
let lastSyncTimestamp = 0;
let seenResetVersion = 0;

function skippedSyncResponse(reason: 'already_running' | 'cooldown' | 'disabled'): ActionResponse<SyncReport> {
  return {
    success: true,
    data: {
      status: 'skipped',
      reason,
      tenantId: '',
      pushed: 0,
      pulled: 0,
      deleted: 0,
      skipped: 0,
      errors: [],
    },
  };
}

/**
 * Lance un cycle de synchronisation (push + pull) avec Supabase.
 * Le JWT Supabase est fourni par le navigateur (session persistée du connecteur).
 * Réservé aux sessions Desktop valides (admin / opérateur).
 * Protégé par un verrou mutex et un cooldown serveur de 60s (contournable via { force: true }).
 */
export async function runCloudSync(
  accessToken: string,
  options?: { force?: boolean }
): Promise<ActionResponse<SyncReport>> {
  // Réglage du poste (2026-11-23) : synchronisation Cloud désactivée → aucun contact avec Supabase.
  if (!isCloudSyncEnabled()) {
    return skippedSyncResponse('disabled');
  }

  const actionLock = getActionSyncLockState();
  const serviceLock = getCloudSyncLockState();

  if (seenResetVersion !== actionLock.resetVersion) {
    isSyncRunning = false;
    lastSyncTimestamp = 0;
    seenResetVersion = actionLock.resetVersion;
  }

  const currentlyRunning = isSyncRunning || actionLock.isSyncRunning || serviceLock.isSyncRunning;
  if (currentlyRunning) {
    return skippedSyncResponse('already_running');
  }

  const effectiveLastSync = Math.max(
    lastSyncTimestamp,
    actionLock.lastSyncTimestamp,
    serviceLock.lastSyncTimestamp
  );
  if (!options?.force && effectiveLastSync > 0 && Date.now() - effectiveLastSync < SYNC_COOLDOWN_MS) {
    return skippedSyncResponse('cooldown');
  }

  isSyncRunning = true;
  actionLock.isSyncRunning = true;
  let syncExecuted = false;

  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Non authentifié' };
    // E1 : droit runCloudSync (lib/permissions.ts) ; un rôle vide, NULL, inconnu ou hérité ne déclenche aucune synchronisation.
    if (!Permissions.runCloudSync(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };
    if (!accessToken) return { success: false, error: 'Session Cloud absente' };

    syncExecuted = true;
    // F2 (lot L2, ADR-0099) : le jeton Cloud est rapproché de l'utilisateur et de l'organisation de la session
    // locale (relus en base par getSession).
    const report = await syncWithCloud(accessToken, { userId: session.userId, localTenantId: session.tenantId ?? null }, options);
    if (report.status !== 'skipped') {
      const finishedAt = Date.now();
      lastSyncTimestamp = finishedAt;
      actionLock.lastSyncTimestamp = finishedAt;
      recordSyncOutcome(null);
    }
    return { success: true, data: report };
  } catch (error: unknown) {
    const message = getErrorMessage(error, 'Échec de la synchronisation');
    if (syncExecuted) {
      const finishedAt = Date.now();
      lastSyncTimestamp = finishedAt;
      actionLock.lastSyncTimestamp = finishedAt;
      recordSyncOutcome(message);
    }
    return { success: false, error: message };
  } finally {
    isSyncRunning = false;
    actionLock.isSyncRunning = false;
  }
}

/** Dernière synchronisation et dernière erreur, pour la carte « Synchronisation Cloud » (audit 24/12, D13). */
export async function getCloudSyncStatusAction(): Promise<ActionResponse<CloudSyncStatus>> {
  const session = await getSession();
  if (!session || !session.userId) return { success: false, error: 'Non authentifié' };
  return { success: true, data: getCloudSyncStatus() };
}

/**
 * Audit 24/12 (D9) : la synchronisation activée APRÈS la configuration initiale ne créait jamais le compte Cloud
 * (seul le setup le faisait) ; la connexion Cloud échouait en silence à chaque ouverture de session.
 * Appelée par l'écran de connexion quand la connexion Cloud est refusée pour un administrateur : crée le compte
 * Cloud avec les identifiants locaux vérifiés, puis rattache l'organisation (premier rattachement uniquement).
 */
export async function ensureCloudAccountAction(password: string): Promise<ActionResponse<{ status: 'done' | 'queued' }>> {
  if (!isCloudSyncEnabled()) return { success: false, error: 'Synchronisation Cloud désactivée sur ce poste.' };
  const session = await getSession();
  if (!session || !session.userId) return { success: false, error: 'Non authentifié' };
  if (String(session.role || '').toLowerCase() !== 'admin') {
    return { success: false, error: "Compte Cloud introuvable : demandez à un administrateur de vous inviter depuis l'écran Utilisateurs." };
  }

  const user = db.prepare('SELECT email, name, phone, password FROM users WHERE id = ? AND deletedAt IS NULL').get(session.userId) as
    | { email?: string; name?: string; phone?: string | null; password?: string }
    | undefined;
  if (!user?.email || !user.password || !(await bcrypt.compare(String(password || ''), user.password))) {
    return { success: false, error: 'Identifiants locaux invalides.' };
  }

  // Un poste déjà synchronisé appartient à une organisation Cloud existante : un nouvel administrateur doit y être
  // invité, jamais créer une seconde organisation (les données du poste y seraient ré-étiquetées).
  const alreadyAttached = db.prepare("SELECT 1 FROM sync_meta WHERE key = 'last_sync_at' OR key LIKE 'pull:%' LIMIT 1").get();
  if (alreadyAttached) {
    return { success: false, error: "Ce poste est déjà rattaché à une organisation Cloud : demandez à un administrateur d'inviter ce compte depuis l'écran Utilisateurs." };
  }

  const settings = db.prepare('SELECT companyName FROM settings WHERE id = 1').get() as { companyName?: string } | undefined;
  const result = await provisionCloudAccount({
    email: user.email,
    password,
    name: user.name || user.email.split('@')[0],
    phone: user.phone || null,
    companyName: settings?.companyName || 'Mon entreprise',
    localTenantId: session.tenantId ?? null,
  });
  if (result.status === 'queued') {
    recordSyncOutcome("Compte Cloud non créé (réseau indisponible ou confirmation e-mail requise) : nouvel essai à la prochaine connexion.");
  }
  return { success: true, data: { status: result.status } };
}
