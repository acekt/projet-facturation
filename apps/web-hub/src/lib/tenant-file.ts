import { formatLongDate, formatNumber, plural } from "@/lib/format";
import { GRACE_PERIOD_DAYS } from "@/lib/kpi/rules";
import type { Tenant360Data } from "@/lib/kpi/tenant360";

/** Textes et comptes de la fiche d'une entreprise (ADR-0109), sans affichage : ils se testent seuls. */

export const deviceName = (device: { deviceName: string | null; deviceId: string }): string => device.deviceName || `Poste ${device.deviceId.slice(0, 8)}`;

/** « Windows 11, version 1.1.0 ». */
export const deviceSystem = (device: { os: string | null; appVersion: string | null }): string =>
  [device.os, device.appVersion && `version ${device.appVersion}`].filter(Boolean).join(", ") || "Système non communiqué";

type User = Tenant360Data["users"][number];
/** Utilisateurs comptés par le quota : actifs, sans le super-administrateur, comme le déclencheur du Cloud (ADR-0105). */
export const countedUsers = (users: readonly Pick<User, "isActive" | "role">[]) => users.filter((u) => u.isActive && u.role !== "superadmin");

/** `full` : à surveiller. `over`, après un passage à une formule plus petite : anormal. */
export type QuotaLevel = "free" | "full" | "over";
export function quotaLevel(used: number, max: number | null | undefined): QuotaLevel {
  if (typeof max !== "number" || used < max) return "free";
  return used > max ? "over" : "full";
}

/** « 3 sur 5 ». Sans formule, ou formule sans limite, la base n'applique aucun quota. */
export const quotaUsage = (used: number, max: number | null | undefined): string =>
  typeof max === "number" ? `${formatNumber(used)} sur ${formatNumber(max)}` : `${formatNumber(used)}, sans limite`;

/** Ce qu'il reste : « Encore 2 places », « Quota atteint », « 1 de trop ». */
export function quotaRoom(used: number, max: number | null | undefined): string {
  if (typeof max !== "number") return "Sans limite";
  if (used > max) return `${formatNumber(used - max)} de trop`;
  return used === max ? "Quota atteint" : `Encore ${plural(max - used, "place")}`;
}

/** La situation de l'entreprise en une phrase, sous son nom. */
export function tenantHeadline({ tenant, plan }: Pick<Tenant360Data, "tenant" | "plan">): string {
  const { state, deadline } = tenant.licence;
  const day = deadline ? formatLongDate(deadline) : null;
  const ended = tenant.status === "trial" ? "Essai terminé" : "Licence échue";
  if (state === "suspended") return `Suspendue${tenant.suspendedAt ? ` le ${formatLongDate(tenant.suspendedAt)}` : ""} : ses postes sont en consultation seule.`;
  if (state === "expired") return `${ended}${day ? ` le ${day}` : ""} : ses postes sont en consultation seule.`;
  if (state === "grace") return `${ended} le ${day}. Sans prolongation, ses postes passent en consultation seule après ${GRACE_PERIOD_DAYS} jours.`;
  if (state === "trial") return day ? `À l'essai jusqu'au ${day}.` : "À l'essai, sans date de fin.";
  const formula = plan ? `Formule ${plan.name}` : "Sans formule";
  return day ? `${formula}, licence valable jusqu'au ${day}.` : `${formula}, licence sans échéance.`;
}

/** Quotas de la formule visée déjà dépassés par l'existant : « 6 utilisateurs actifs pour 3 autorisés ». */
export function exceededQuotas(target: { maxUsers: number | null; maxDevices: number | null }, users: number, devices: number): string[] {
  const over: string[] = [];
  if (quotaLevel(users, target.maxUsers) === "over") over.push(`${plural(users, "utilisateur actif", "utilisateurs actifs")} pour ${formatNumber(target.maxUsers)} autorisés`);
  if (quotaLevel(devices, target.maxDevices) === "over") over.push(`${plural(devices, "poste")} pour ${formatNumber(target.maxDevices)} autorisés`);
  return over;
}
