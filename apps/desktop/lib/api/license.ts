import db from '@/lib/db';
import { daysBetween, timestampToIsoDay } from '@/lib/utils/date-time';
import { plural } from '@/lib/utils/french';

export interface ILicenseStatus {
  status: 'active' | 'trial' | 'suspended' | 'expired';
  isReadOnly: boolean;
  licenseExpiresAt: string | null;
  daysRemaining: number | null;
  isInGracePeriod: boolean;
  message?: string;
}

export class LicenseRestrictedError extends Error {
  public readonly isReadOnly: boolean = true;
  public readonly licenseStatus: 'expired' | 'suspended';

  constructor(message: string, licenseStatus: 'expired' | 'suspended' = 'expired') {
    super(message);
    this.name = 'LicenseRestrictedError';
    this.licenseStatus = licenseStatus;
  }
}

const GRACE_PERIOD_DAYS = 7;

/**
 * Lit une clé dans la table sync_meta de SQLite local.
 */
function getMeta(key: string): string | null {
  try {
    const row = db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value ?? null;
  } catch {
    return null;
  }
}

/**
 * Enregistre une clé dans la table sync_meta.
 */
function setMeta(key: string, value: string) {
  try {
    db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
  } catch (err) {
    console.warn('[license] Failed to write to sync_meta:', err);
  }
}

/**
 * Met à jour le cache local de statut de licence (appelé notamment lors de la synchronisation Cloud ou de l'enrôlement).
 */
export function updateCachedLicenseStatus(
  tenantId: string,
  status: 'active' | 'trial' | 'suspended' | 'expired',
  expiresAt?: string | null
): void {
  setMeta(`license:status:${tenantId}`, status);
  if (expiresAt !== undefined) {
    setMeta(`license:expires_at:${tenantId}`, expiresAt || '');
  }
  setMeta('license:last_checked_at', new Date().toISOString());
}

/**
 * Évalue le statut de la licence pour un tenant donné à partir de SQLite local (sync_meta ou tenants local).
 */
export function getLicenseStatus(tenantId?: string | null): ILicenseStatus {
  if (!tenantId) {
    // Si aucun tenant n'est encore configuré, on autorise l'accès (mode setup / standalone initial)
    return {
      status: 'active',
      isReadOnly: false,
      licenseExpiresAt: null,
      daysRemaining: null,
      isInGracePeriod: false,
    };
  }

  // 1. Chercher dans sync_meta
  let rawStatus = getMeta(`license:status:${tenantId}`) || getMeta('license:status');
  let rawExpiresAt = getMeta(`license:expires_at:${tenantId}`) || getMeta('license:expires_at');

  // 2. Si non trouvé dans sync_meta, chercher dans la table tenants locale si elle existe
  if (!rawStatus) {
    try {
      const tenantRow = db.prepare('SELECT status, license_expires_at, trial_ends_at FROM tenants WHERE id = ?').get(tenantId) as {
        status?: string;
        license_expires_at?: string;
        trial_ends_at?: string;
      } | undefined;

      if (tenantRow) {
        rawStatus = tenantRow.status || null;
        rawExpiresAt = tenantRow.license_expires_at || tenantRow.trial_ends_at || null;
      }
    } catch {
      // Table tenants peut ne pas exister dans un SQLite local V1
    }
  }

  const status = (rawStatus as 'active' | 'trial' | 'suspended' | 'expired') || 'active';
  const expiresAt = rawExpiresAt && rawExpiresAt.trim() !== '' ? rawExpiresAt : null;

  const isTrial = status === 'trial';
  let daysRemaining: number | null = null;
  let isInGracePeriod = false;
  let isReadOnly = false;
  let message: string | undefined;

  if (status === 'suspended') {
    isReadOnly = true;
    message = "Organisation suspendue : l'accès d'émission de votre entreprise a été suspendu par l'administrateur du Hub. L'application reste en mode consultation et impression.";
    return {
      status: 'suspended',
      isReadOnly: true,
      licenseExpiresAt: expiresAt,
      daysRemaining: 0,
      isInGracePeriod: false,
      message,
    };
  }

  if (expiresAt) {
    const expiryTime = new Date(expiresAt).getTime();
    if (!isNaN(expiryTime)) {
      const now = Date.now();
      const diffMs = expiryTime - now;
      // Écart entre deux dates du calendrier : celui que l'on compte en lisant l'échéance affichée à côté.
      daysRemaining = daysBetween(timestampToIsoDay(now), timestampToIsoDay(expiryTime));

      if (diffMs < 0) {
        // Expiré. Les 7 jours de grâce, eux, se comptent à l'heure près.
        const daysSinceExpiry = Math.abs(Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
        if (daysSinceExpiry <= GRACE_PERIOD_DAYS && status !== 'expired') {
          // Dans la période de grâce de 7 jours
          isInGracePeriod = true;
          isReadOnly = false;
          const ago = daysRemaining === 0 ? "aujourd'hui" : `il y a ${-daysRemaining} jour${plural(-daysRemaining)}`;
          const graceLeft = GRACE_PERIOD_DAYS + daysRemaining;
          message = `Attention : ${isTrial ? "votre période d'essai s'est terminée" : 'votre abonnement a expiré'} ${ago}. Période de grâce active (${graceLeft > 0 ? `encore ${graceLeft} jour${plural(graceLeft)}` : 'dernier jour'}). Renouvelez votre licence pour éviter le passage en consultation seule.`;
        } else {
          // Période de grâce dépassée ou statut explicitement 'expired'
          isReadOnly = true;
          message = isTrial
            ? "Période d'essai terminée : l'application est en mode consultation seule. Vous pouvez consulter, exporter et imprimer vos documents existants. Souscrivez un abonnement pour émettre de nouveaux documents."
            : "Licence Facturier expirée : l'application est en mode consultation seule. Vous pouvez consulter, exporter et imprimer vos documents existants. Renouvelez votre abonnement pour émettre de nouveaux documents.";
        }
      } else if (daysRemaining <= 15) {
        const when = daysRemaining === 0 ? "aujourd'hui" : `dans ${daysRemaining} jour${plural(daysRemaining)}`;
        message = isTrial
          ? `Votre période d'essai se termine ${when}. Pensez à souscrire un abonnement.`
          : `Votre licence Facturier expire ${when}. Pensez à renouveler votre abonnement.`;
      }
    }
  } else if (status === 'expired') {
    isReadOnly = true;
    message = "Licence Facturier expirée : l'application est en mode consultation seule. Vous pouvez consulter, exporter et imprimer vos documents existants.";
  }

  return {
    status: isReadOnly ? 'expired' : status,
    isReadOnly,
    licenseExpiresAt: expiresAt,
    daysRemaining,
    isInGracePeriod,
    message,
  };
}

/**
 * Quotas de la formule (ADR-0105) : limites lues dans le Cloud à chaque synchronisation et gardées sur le poste,
 * pour refuser un utilisateur de trop même hors ligne. `null` = inconnu (poste jamais rattaché) ou illimité.
 */
export interface IPlanQuota {
  planName: string | null;
  maxUsers: number | null;
  maxDevices: number | null;
}

const toLimit = (v: unknown): number | null => {
  const n = Number(v);
  return v === null || v === undefined || !Number.isFinite(n) || n <= 0 ? null : Math.floor(n);
};

export function updateCachedPlanQuota(tenantId: string, quota: { planName?: unknown; maxUsers?: unknown; maxDevices?: unknown } | null): void {
  const value: IPlanQuota = {
    planName: quota?.planName ? String(quota.planName) : null,
    maxUsers: toLimit(quota?.maxUsers),
    maxDevices: toLimit(quota?.maxDevices),
  };
  setMeta(`plan:quota:${tenantId}`, JSON.stringify(value));
}

export function getCachedPlanQuota(tenantId?: string | null): IPlanQuota | null {
  if (!tenantId) return null;
  const raw = getMeta(`plan:quota:${tenantId}`);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as IPlanQuota;
    return { planName: parsed.planName ?? null, maxUsers: toLimit(parsed.maxUsers), maxDevices: toLimit(parsed.maxDevices) };
  } catch {
    return null;
  }
}

/**
 * Message de refus si un utilisateur actif de plus dépasserait le quota de la formule, sinon null.
 * `activeUsersExcludingTarget` : utilisateurs actifs de l'organisation, sans celui qu'on crée ou réactive.
 */
export function userQuotaRefusal(tenantId: string | null | undefined, activeUsersExcludingTarget: number): string | null {
  const quota = getCachedPlanQuota(tenantId);
  if (!quota || quota.maxUsers === null) return null;
  if (activeUsersExcludingTarget < quota.maxUsers) return null;
  const plan = quota.planName ? ` de la formule « ${quota.planName} »` : '';
  return `Quota d'utilisateurs atteint (${activeUsersExcludingTarget}/${quota.maxUsers})${plan}. Désactivez un utilisateur ou demandez une formule supérieure.`;
}

/**
 * Garde d'autorisation d'émission de document comptable (facture, devis, avoir).
 * Lève une exception si l'entreprise est en mode lecture seule (licence échue hors période de grâce ou suspendue).
 */
export function assertLicenseAllowsCreation(tenantId?: string | null): void {
  const license = getLicenseStatus(tenantId);
  if (license.isReadOnly) {
    const errorMsg = license.message || "Licence Facturier expirée : l'application est en mode consultation seule. Renouvelez votre abonnement pour émettre de nouveaux documents.";
    throw new LicenseRestrictedError(errorMsg, license.status === 'suspended' ? 'suspended' : 'expired');
  }
}

/**
 * Même garde, sous forme de message : le refus à afficher, ou `null` si l'action est permise.
 * Toute action qui crée, modifie, convertit ou annule une facture, un devis ou un avoir passe par ici (ADR-0106) :
 * reprendre un brouillon, convertir un devis ou annuler une facture émet aussi un document.
 */
export function licenseCreationRefusal(tenantId?: string | null): string | null {
  try {
    assertLicenseAllowsCreation(tenantId);
    return null;
  } catch (error) {
    if (error instanceof LicenseRestrictedError) return error.message;
    throw error;
  }
}
