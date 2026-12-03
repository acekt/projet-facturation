import { getLocalTodayIso } from "@/lib/utils";

/**
 * Règle UNIQUE de validité d'un devis (mission 09, lot 2, constat C7).
 *
 * Un devis « valable jusqu'au 24/11 » l'est pendant toute la journée du 24/11, à l'heure locale du poste.
 * Il expire le 25/11 à 00:00. Avant ce module, trois règles coexistaient : le serveur lisait la date comme
 * minuit UTC (expiration à 01:00 le dernier jour), l'écran attendait le lendemain, et les indicateurs
 * comparaient en UTC.
 *
 * Utilisable par l'interface et par le serveur (aucune dépendance à la base).
 */
export function isQuoteValidityExpired(validUntil: string | null | undefined, todayIso: string = getLocalTodayIso()): boolean {
  if (!validUntil) return false;
  const day = String(validUntil).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  return day < todayIso;
}

/** Statuts auxquels l'expiration s'applique : un devis converti, refusé ou brouillon garde son statut. */
const EXPIRABLE_QUOTE_STATUSES = new Set(["EN_ATTENTE", "ENVOYE"]);

/** Statut effectif d'un devis : « EXPIRED » si un devis en cours a dépassé sa date de validité. */
export function effectiveQuoteStatus<T extends string>(status: T, validUntil: string | null | undefined, todayIso?: string): T | "EXPIRED" {
  const upper = String(status || "").toUpperCase();
  if (EXPIRABLE_QUOTE_STATUSES.has(upper) && isQuoteValidityExpired(validUntil, todayIso)) return "EXPIRED";
  return status;
}
