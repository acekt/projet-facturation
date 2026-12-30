"use server";

import { getActiveAnnouncements, isFlagEnabled, type HubAnnouncement } from '@/lib/api/hub-cache';
import { getSession } from '@/lib/api/auth';
import { getCachedPlanQuota, getLicenseStatus } from '@/lib/api/license';
import { resolveActiveTenantId } from '@/lib/api/tenant';

export async function getDesktopAnnouncementsAction(): Promise<{ success: boolean; data: HubAnnouncement[] }> {
  try {
    const announcements = getActiveAnnouncements();
    return { success: true, data: announcements };
  } catch (error) {
    console.error('[getDesktopAnnouncementsAction] Erreur:', error);
    return { success: false, data: [] };
  }
}

export async function checkFeatureFlagAction(flagKey: string): Promise<{ success: boolean; enabled: boolean }> {
  try {
    const enabled = isFlagEnabled(flagKey);
    return { success: true, enabled };
  } catch {
    return { success: false, enabled: false };
  }
}

/**
 * Audit 24/12 (D13) : état de licence de l'organisation active, pour le bandeau de l'application.
 * Une suspension par le Hub n'était connue que des gardes serveur : l'utilisateur ne la découvrait qu'au refus
 * d'enregistrement d'une facture.
 */
export async function getLicenseBannerAction(): Promise<{
  success: boolean;
  data: {
    status: string;
    isReadOnly: boolean;
    message: string | null;
    expiresAt: string | null;
    daysRemaining: number | null;
    isInGracePeriod: boolean;
    planName: string | null;
    maxUsers: number | null;
    maxDevices: number | null;
  } | null;
}> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, data: null };
    const tenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const license = getLicenseStatus(tenantId);
    const quota = getCachedPlanQuota(tenantId);
    return {
      success: true,
      data: {
        status: license.status,
        isReadOnly: license.isReadOnly,
        message: license.message ?? null,
        expiresAt: license.licenseExpiresAt,
        daysRemaining: license.daysRemaining,
        isInGracePeriod: license.isInGracePeriod,
        planName: quota?.planName ?? null,
        maxUsers: quota?.maxUsers ?? null,
        maxDevices: quota?.maxDevices ?? null,
      },
    };
  } catch {
    return { success: false, data: null };
  }
}
