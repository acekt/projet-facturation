import { capitalize, firstOfMonth } from "@workspace/ui/lib/french";

/**
 * Formats d'affichage uniques du Hub (ADR-0106). Le serveur (Vercel, UTC) et le navigateur doivent écrire la même
 * date : tout est exprimé à l'heure de Libreville, sinon une opération de 23 h 30 changeait de jour selon l'endroit
 * où la page était calculée.
 */
export const HUB_TIME_ZONE = "Africa/Libreville";
const HUB_UTC_OFFSET = "+01:00"; // Gabon : UTC+1 toute l'année, sans heure d'été.

const NBSP = "\u00a0";
const intl = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
/** Les espaces fines d'Intl varient d'un environnement à l'autre : une seule espace insécable partout. */
const clean = (s: string) => s.replace(/[\u202f\u00a0\s]/g, NBSP);

export function formatNumber(value: number | null | undefined): string {
  const n = Number(value);
  return Number.isFinite(n) ? clean(intl.format(n)) : "—";
}

export function formatFcfa(value: number | null | undefined): string {
  const n = Number(value);
  return Number.isFinite(n) ? `${formatNumber(Math.round(n))}${NBSP}FCFA` : "—";
}

/** Montant abrégé pour les axes de graphique : 1,2 M, 350 k. */
export function formatCompact(value: number): string {
  const abs = Math.abs(value);
  const short = (n: number, unit: string) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 }).replace(/[\u202f\s]/g, NBSP)}${NBSP}${unit}`;
  if (abs >= 1_000_000_000) return short(value / 1_000_000_000, "Md");
  if (abs >= 1_000_000) return short(value / 1_000_000, "M");
  if (abs >= 1_000) return short(value / 1_000, "k");
  return formatNumber(value);
}

export function formatPercent(value: number | null | undefined): string {
  return value === null || value === undefined || !Number.isFinite(value)
    ? "—"
    : `${value.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}%`;
}

type DateInput = string | number | Date | null | undefined;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

function toDate(value: DateInput): Date | null {
  if (value === null || value === undefined || value === "") return null;
  // Un jour sans heure (date d'une facture) est un jour du Gabon, pas minuit UTC.
  const d = new Date(typeof value === "string" && DAY_RE.test(value) ? `${value}T12:00:00${HUB_UTC_OFFSET}` : value);
  return Number.isNaN(d.getTime()) ? null : d;
}

const dayKey = new Intl.DateTimeFormat("en-CA", { timeZone: HUB_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const dateFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });
const shortFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, day: "2-digit", month: "2-digit" });
const longFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, day: "numeric", month: "long", year: "numeric" });
const weekdayFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, weekday: "short" });
const dayNumberFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, day: "numeric" });
const timeFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, hour: "2-digit", minute: "2-digit" });
const timeSecFmt = new Intl.DateTimeFormat("fr-FR", { timeZone: HUB_TIME_ZONE, hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** Jour civil au Gabon, « AAAA-MM-JJ ». */
export function localDay(value: DateInput = Date.now()): string {
  const d = toDate(value);
  return d ? dayKey.format(d) : "";
}

/** Les `count` derniers jours civils, du plus ancien à aujourd'hui. */
export function lastLocalDays(count: number, now: number = Date.now()): string[] {
  return Array.from({ length: count }, (_, i) => localDay(now - (count - 1 - i) * 86_400_000));
}

/** Premier instant (UTC) d'un jour civil du Gabon, pour filtrer une colonne timestamptz. */
export function dayStartIso(day: string): string {
  return new Date(`${day}T00:00:00${HUB_UTC_OFFSET}`).toISOString();
}

/** Dernière seconde d'un jour civil du Gabon : une date de fin inclut le jour choisi. */
export function dayEndIso(day: string): string {
  return new Date(`${day}T23:59:59${HUB_UTC_OFFSET}`).toISOString();
}

const withFmt = (fmt: Intl.DateTimeFormat) => (value: DateInput): string => {
  const d = toDate(value);
  return d ? fmt.format(d) : "—";
};
export const formatDate = withFmt(dateFmt);
export const formatShortDay = withFmt(shortFmt);
/** « 1er janvier 2027 », « 29 mars 2027 ». */
export const formatLongDate = (value: DateInput): string => firstOfMonth(withFmt(longFmt)(value));
export const formatTime = withFmt(timeFmt);
export const formatTimeSeconds = withFmt(timeSecFmt);
/** « Mar. », sous les barres d'une semaine. */
export const formatWeekday = (value: DateInput): string => capitalize(withFmt(weekdayFmt)(value));
/** « Mar. 29 », « Ven. 1er », sous un graphique de quelques jours. */
export const formatWeekdayNumber = (value: DateInput): string => `${formatWeekday(value)}${NBSP}${firstOfMonth(withFmt(dayNumberFmt)(value))}`;
export function formatDateTime(value: DateInput): string {
  const d = toDate(value);
  return d ? `${dateFmt.format(d)} à ${timeFmt.format(d)}` : "—";
}

/** « il y a 3 h » ; au-delà de 30 jours, la date. */
export function formatRelative(value: DateInput, now: number = Date.now()): string {
  const d = toDate(value);
  if (!d) return "jamais";
  const seconds = Math.floor((now - d.getTime()) / 1000);
  if (seconds < 60) return "à l'instant";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `il y a ${minutes}${NBSP}min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours}${NBSP}h`;
  const days = Math.floor(hours / 24);
  return days <= 30 ? `il y a ${days}${NBSP}j` : `le ${dateFmt.format(d)}`;
}

export function formatDuration(ms: number | null | undefined): string {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return "—";
  return n < 1000 ? `${Math.round(n)}${NBSP}ms` : `${(n / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}${NBSP}s`;
}

export function plural(count: number, one: string, many: string = `${one}s`): string {
  return `${formatNumber(count)} ${Math.abs(count) < 2 ? one : many}`;
}

const PERIOD_SUFFIX: Record<string, string> = { monthly: " /\u00a0mois", annual: " /\u00a0an", lifetime: " (paiement unique)" };
export const BILLING_PERIOD_LABELS: Record<string, string> = { monthly: "Mensuelle", annual: "Annuelle", lifetime: "À vie (paiement unique)" };

/** Prix d'une formule avec sa vraie périodicité : une formule annuelle était affichée « / mois ». */
export function formatPlanPrice(priceXaf: number, billingPeriod: string | null | undefined): string {
  if (!Number(priceXaf)) return "Gratuit";
  return `${formatFcfa(priceXaf)}${PERIOD_SUFFIX[billingPeriod || "monthly"] ?? ""}`;
}

/** Formule et son prix, sur une ligne : « Pro, 25 000 FCFA / mois ». « Essai Gratuit, Gratuit » se répétait. */
export function formatPlan(name: string, priceXaf: number, billingPeriod: string | null | undefined): string {
  if (Number(priceXaf)) return `${name}, ${formatPlanPrice(priceXaf, billingPeriod)}`;
  return /gratuit/i.test(name) ? name : `${name}, gratuit`;
}

/** Cellule CSV : guillemets si nécessaire ; un texte commençant par = + - @ ne doit pas devenir une formule dans Excel. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  // Excel en français lit « 71.5 » comme du texte ou une date : virgule décimale, comme le séparateur « ; ».
  if (typeof value === "number") return Number.isFinite(value) ? String(value).replace(".", ",") : "";
  let s = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildCsv(headers: string[], rows: unknown[][]): string {
  return `\uFEFF${[headers, ...rows].map((r) => r.map(csvCell).join(";")).join("\r\n")}\r\n`;
}

/** Un seul format d'export dans tout le Hub : UTF-8 avec BOM et point-virgule (Excel en français). */
export function downloadCsv(baseName: string, headers: string[], rows: unknown[][]): void {
  const url = URL.createObjectURL(new Blob([buildCsv(headers, rows)], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${baseName}-${localDay()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
