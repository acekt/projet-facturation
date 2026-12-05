"use server";

import { getSession } from '@/lib/api/auth';
import {
  getActionSyncLockState,
  getCloudSyncLockState,
  SYNC_COOLDOWN_MS,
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
    }
    return { success: true, data: report };
  } catch (error: unknown) {
    if (syncExecuted) {
      const finishedAt = Date.now();
      lastSyncTimestamp = finishedAt;
      actionLock.lastSyncTimestamp = finishedAt;
    }
    return { success: false, error: getErrorMessage(error, 'Échec de la synchronisation') };
  } finally {
    isSyncRunning = false;
    actionLock.isSyncRunning = false;
  }
}
