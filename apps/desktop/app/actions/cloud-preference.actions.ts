"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { isCloudSyncEnabled, setCloudSyncEnabled } from '@/lib/cloud/cloudSyncPreference';
import type { ActionResponse } from '@/lib/types/api';
import { Permissions } from '@/lib/permissions';

/**
 * État du réglage « Synchronisation Cloud » de ce poste.
 * Sans session : lu par l'écran de connexion pour savoir s'il peut contacter Supabase. Ne révèle qu'un booléen.
 */
export async function getCloudSyncPreference(): Promise<ActionResponse<{ enabled: boolean }>> {
  try {
    return { success: true, data: { enabled: isCloudSyncEnabled() } };
  } catch {
    return { success: true, data: { enabled: false } };
  }
}

/** Active ou désactive la synchronisation Cloud sur ce poste (administrateur uniquement, tracé). */
export async function setCloudSyncPreference(enabled: boolean): Promise<ActionResponse<{ enabled: boolean }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Non authentifié' };
    if (!Permissions.manageCloudPreference(session.role)) return { success: false, error: "Seul un administrateur peut modifier ce réglage." };
    if (typeof enabled !== 'boolean') return { success: false, error: 'Valeur invalide' };

    const author = session.name || session.username || null;
    setCloudSyncEnabled(enabled, author);
    logAudit(
      'UPDATE',
      'settings',
      'cloud-sync',
      enabled ? 'Synchronisation Cloud activée sur ce poste' : 'Synchronisation Cloud désactivée sur ce poste',
      session.userId,
      author,
      session.tenantId ?? null
    );
    return { success: true, data: { enabled } };
  } catch (error) {
    console.error('[Action setCloudSyncPreference] Error:', error);
    return { success: false, error: "Impossible d'enregistrer le réglage" };
  }
}
