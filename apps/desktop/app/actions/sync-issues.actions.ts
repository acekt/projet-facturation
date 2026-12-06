"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { Permissions } from '@/lib/permissions';
import type { ActionResponse } from '@/lib/types/api';
import {
  listSyncFailures,
  listOpenConflicts,
  releaseSyncFailure,
  type SyncFailureItem,
  type SyncConflictItem,
} from '@/lib/sync/syncIssues';

const FORBIDDEN = "Seul un administrateur peut consulter les problèmes de synchronisation.";

async function adminContext() {
  const session = await getSession();
  if (!session || !session.userId) return { error: 'Non authentifié' as const };
  if (!Permissions.manageSyncIssues(session.role)) return { error: FORBIDDEN };
  const tenantId = resolveActiveTenantId(session.userId, session.tenantId);
  if (!tenantId) return { error: 'Organisation introuvable pour cette session.' };
  return { session, tenantId };
}

/** Échecs d'envoi et conflits de numérotation ouverts de l'organisation (administrateur, lecture seule). */
export async function getSyncIssuesAction(): Promise<ActionResponse<{ failures: SyncFailureItem[]; conflicts: SyncConflictItem[] }>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    return { success: true, data: { failures: listSyncFailures(ctx.tenantId), conflicts: listOpenConflicts(ctx.tenantId) } };
  } catch (error) {
    console.error('[Action getSyncIssuesAction] Error:', error);
    return { success: false, error: 'Impossible de lire les problèmes de synchronisation.' };
  }
}

/**
 * Lève l'échec d'envoi d'une ligne : elle repartira à la prochaine synchronisation. Aucune donnée métier n'est
 * modifiée ; l'opération est tracée au journal d'audit.
 */
export async function retrySyncRecordAction(table: string, recordId: string): Promise<ActionResponse<{ released: true }>> {
  try {
    const ctx = await adminContext();
    if ('error' in ctx) return { success: false, error: ctx.error as string };
    if (typeof table !== 'string' || typeof recordId !== 'string' || !table || !recordId) {
      return { success: false, error: 'Requête invalide.' };
    }
    const released = releaseSyncFailure(ctx.tenantId, table, recordId);
    if (!released) return { success: false, error: 'Aucun échec de synchronisation pour cette ligne.' };
    const author = ctx.session.name || ctx.session.username || null;
    logAudit(
      'UPDATE',
      'sync',
      `${table}#${recordId}`,
      `Nouvel envoi demandé après un échec de synchronisation : ${table} ${released.label ?? recordId}`,
      ctx.session.userId,
      author,
      ctx.tenantId
    );
    return { success: true, data: { released: true } };
  } catch (error) {
    console.error('[Action retrySyncRecordAction] Error:', error);
    return { success: false, error: "Impossible de relancer l'envoi de cette ligne." };
  }
}
