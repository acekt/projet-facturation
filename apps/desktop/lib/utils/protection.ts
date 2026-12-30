import type { CloudState } from "@/lib/utils/data-status";
import { daysBetween, formatDayLabel, formatTimestampRelative, formatTimestampTime, timestampToIsoDay } from "@/lib/utils/date-time";
import { capitalize, countInWords, plural } from "@/lib/utils/french";

export interface BackupItem {
  filename: string;
  sizeBytes: number;
  createdAt: string;
  label: string;
}

const BACKUP_LABELS: Record<string, string> = {
  daily: "Quotidienne",
  manual: "Faite à la main",
  "avant-restauration": "Avant une restauration",
  "avant-mise-a-jour": "Avant une mise à jour",
};

/** « Quotidienne ». Un fichier d'une ancienne version (backup_2026-01-31) n'a pas d'origine connue. */
export const backupLabel = (label: string) => BACKUP_LABELS[label] ?? "Ancienne sauvegarde";

export const formatBackupSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;

/** « Aujourd'hui, 08:12 ». */
export const backupTitle = (backup: Pick<BackupItem, "createdAt">, now: Date = new Date()) =>
  `${formatDayLabel(timestampToIsoDay(backup.createdAt), timestampToIsoDay(now))}, ${formatTimestampTime(backup.createdAt)}`;

/** « 15 minutes », « 4 heures ». */
export function formatIdleDelay(minutes: number): string {
  if (minutes >= 60 && minutes % 60 === 0) return `${minutes / 60} heure${plural(minutes / 60)}`;
  return `${minutes} minute${plural(minutes)}`;
}

export interface ProtectionPoint {
  id: "backup" | "cloud" | "session" | "access";
  /** `warn` : quelque chose à faire. `info` : un choix ou une attente, rien d'anormal. */
  state: "ok" | "warn" | "info";
  title: string;
  text: string;
}

/** Une sauvegarde est faite à chaque premier lancement de la journée : au-delà de trois jours, il en manque. */
const STALE_BACKUP_DAYS = 3;

/**
 * Ce qui protège les données de ce poste, tel que constaté à l'instant. Une information inconnue (`undefined` : lecture en
 * cours, ou droit réservé à l'administrateur) n'est pas affichée : on n'affirme que ce que l'on a vérifié.
 */
export function describeProtection(
  facts: { lastBackup?: BackupItem | null; cloud?: CloudState | null; sessionTimeout: number; activeAccounts?: number },
  now: Date
): ProtectionPoint[] {
  const points: ProtectionPoint[] = [];
  const { lastBackup, cloud, sessionTimeout, activeAccounts } = facts;

  if (lastBackup === null) {
    points.push({ id: "backup", state: "warn", title: "Sauvegarde du poste", text: "Aucune pour le moment" });
  } else if (lastBackup) {
    const age = daysBetween(timestampToIsoDay(lastBackup.createdAt), timestampToIsoDay(now));
    points.push({
      id: "backup",
      state: age > STALE_BACKUP_DAYS ? "warn" : "ok",
      title: age > STALE_BACKUP_DAYS ? "Sauvegarde ancienne" : age <= 0 ? "Sauvegarde du jour" : "Sauvegarde récente",
      text: `${capitalize(formatTimestampRelative(lastBackup.createdAt, now))}, ${formatBackupSize(lastBackup.sizeBytes)}`,
    });
  }

  if (cloud) points.push(describeCloud(cloud, now));

  points.push(
    sessionTimeout > 0
      ? { id: "session", state: "ok", title: "Déconnexion automatique", text: `Après ${formatIdleDelay(sessionTimeout)} sans activité` }
      : { id: "session", state: "warn", title: "Déconnexion automatique", text: "Jamais, même poste laissé ouvert" }
  );

  if (activeAccounts) {
    points.push({
      id: "access",
      state: "ok",
      title: "Accès par mot de passe",
      text: `${capitalize(countInWords(activeAccounts, "m"))} compte${plural(activeAccounts)} actif${plural(activeAccounts)}`,
    });
  }
  return points;
}

function describeCloud(cloud: CloudState, now: Date): ProtectionPoint {
  const point = { id: "cloud", title: "Copie dans le Cloud" } as const;
  if (!cloud.enabled) return { ...point, state: "info", text: "Désactivée sur ce poste" };
  if (cloud.connected === false) return { ...point, state: "warn", text: "En pause : reconnectez-vous" };
  if (cloud.lastError) return { ...point, state: "warn", text: "Le dernier envoi a échoué" };
  if (cloud.failures) return { ...point, state: "warn", text: `${capitalize(countInWords(cloud.failures))} ligne${plural(cloud.failures)} refusée${plural(cloud.failures)}` };
  if (!cloud.lastSyncAt) return { ...point, state: "info", text: "Première copie à venir" };
  return { ...point, state: "ok", text: `Faite ${formatTimestampRelative(cloud.lastSyncAt, now)}` };
}

/** Titre du panneau « Protection des données ». */
export function protectionHeadline(points: ProtectionPoint[], checkedAt: Date): { title: string; text: string; warnings: number } {
  const warnings = points.filter((point) => point.state === "warn").length;
  const time = formatTimestampTime(checkedAt);
  if (warnings === 0) return { title: "Vos données sont protégées", text: `Vérifié à ${time}. Rien à faire.`, warnings };
  return {
    title: `${capitalize(countInWords(warnings, "m"))} point${plural(warnings)} à vérifier`,
    text: `Vérifié à ${time}. Vos données restent enregistrées sur cet ordinateur.`,
    warnings,
  };
}
