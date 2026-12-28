/**
 * Horodatages techniques (création, dernière connexion, journal) affichés à l'heure du Gabon (ADR-0106).
 * SQLite enregistre « 2026-12-28 23:30:00 » en temps universel, sans l'indiquer : lu tel quel, un événement de
 * 23 h 30 s'affichait à la date de la veille.
 */
const TIME_ZONE = "Africa/Libreville";

export function parseTimestamp(value: string | number | Date | null | undefined): Date | null {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string") {
    const raw = value.trim();
    const sqlite = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)$/.exec(raw);
    const date = new Date(sqlite ? `${sqlite[1]}T${sqlite[2]}Z` : raw);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const dayFormat = new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE });

/** « 28/12/2026 », ou `fallback` si la date manque. */
export function formatTimestampDay(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = parseTimestamp(value);
  return date ? dayFormat.format(date) : fallback;
}

/** « 28/12/2026 à 14:05 », ou `fallback` si la date manque. */
export function formatTimestamp(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = parseTimestamp(value);
  return date ? `${dayFormat.format(date)} à ${timeFormat.format(date)}` : fallback;
}
