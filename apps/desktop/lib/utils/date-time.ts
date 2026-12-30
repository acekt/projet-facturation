import { firstOfMonth } from "@workspace/ui/lib/french";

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

/** Jour local « AAAA-MM-JJ » d'un horodatage, à comparer avec la date d'un document. Vide si la date manque. */
export function timestampToIsoDay(value: string | number | Date | null | undefined): string {
  const date = parseTimestamp(value);
  return date ? dayFormat.format(date).split("/").reverse().join("-") : "";
}

/** « 28/12/2026 à 14:05 », ou `fallback` si la date manque. */
export function formatTimestamp(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = parseTimestamp(value);
  return date ? `${dayFormat.format(date)} à ${timeFormat.format(date)}` : fallback;
}

/** « 14:05 », ou `fallback` si la date manque. */
export function formatTimestampTime(value: string | number | Date | null | undefined, fallback = "—"): string {
  const date = parseTimestamp(value);
  return date ? timeFormat.format(date) : fallback;
}

const shortDayFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: TIME_ZONE });

/** Pour une colonne étroite : « 14:05 » aujourd'hui, puis « hier », « 28 déc. », et l'année si elle diffère. */
export function formatTimestampCompact(value: string | number | Date | null | undefined, now: Date = new Date(), fallback = "—"): string {
  const date = parseTimestamp(value);
  if (!date) return fallback;
  const day = dayFormat.format(date);
  if (day === dayFormat.format(now)) return timeFormat.format(date);
  if (day === dayFormat.format(new Date(now.getTime() - 86_400_000))) return "hier";
  return day.slice(-4) === dayFormat.format(now).slice(-4) ? firstOfMonth(shortDayFormat.format(date)) : day;
}

/** « il y a 2 min », « aujourd'hui à 08:12 », « hier à 18:40 », sinon la date complète. */
export function formatTimestampRelative(value: string | number | Date | null | undefined, now: Date = new Date(), fallback = "—"): string {
  const date = parseTimestamp(value);
  if (!date) return fallback;
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  // Une horloge en avance donnerait « il y a -3 min ».
  if (minutes < 1) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const day = dayFormat.format(date);
  if (day === dayFormat.format(now)) return `aujourd'hui à ${timeFormat.format(date)}`;
  if (day === dayFormat.format(new Date(now.getTime() - 86_400_000))) return `hier à ${timeFormat.format(date)}`;
  return `${day} à ${timeFormat.format(date)}`;
}

/** Nombre de jours entre deux dates « AAAA-MM-JJ » (négatif si la seconde est avant la première). */
export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to.slice(0, 10)}T00:00:00Z`) - Date.parse(`${from.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

const DAY_STYLES = {
  short: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" }),
  long: new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" }),
} as const;

/** Jour d'une ligne de liste : « Aujourd'hui », « Hier », sinon « 24 déc. ». */
export function formatDayLabel(value: string, todayIso: string): string {
  const age = daysBetween(value, todayIso);
  if (age === 0) return "Aujourd'hui";
  return age === 1 ? "Hier" : formatDayInWords(value, todayIso);
}

/** Au-delà de six mois d'écart, « 3 févr. » ne dit plus de quelle année on parle. */
const OBVIOUS_YEAR_DAYS = 183;

/**
 * Date d'un document en toutes lettres : « 18 déc. » ou « 4 janvier ». L'année s'ajoute quand elle ne va pas de soi.
 * `todayIso` est la date locale du poste ; aucune heure n'intervient, donc aucun décalage de fuseau.
 */
export function formatDayInWords(value: string | null | undefined, todayIso: string, style: keyof typeof DAY_STYLES = "short", fallback = "—"): string {
  const iso = String(value ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(Date.parse(`${iso}T00:00:00Z`))) return fallback;
  const text = firstOfMonth(DAY_STYLES[style].format(new Date(`${iso}T00:00:00Z`)));
  const obvious = iso.slice(0, 4) === todayIso.slice(0, 4) || Math.abs(daysBetween(iso, todayIso)) <= OBVIOUS_YEAR_DAYS;
  return obvious ? text : `${text} ${iso.slice(0, 4)}`;
}
