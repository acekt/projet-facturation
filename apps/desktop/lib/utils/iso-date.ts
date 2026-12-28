import { getLocalTodayIso } from "@/lib/utils";

/** Validité d'un devis, et délai de règlement si l'entreprise n'en a pas choisi (jours). */
export const DEFAULT_DOCUMENT_DELAY_DAYS = 30;

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/**
 * Ajoute des jours à une date « AAAA-MM-JJ », sans passer par l'heure du poste.
 * `new Date(...).toISOString()` donnait la veille entre minuit et 1 h (Libreville = UTC+1).
 */
export function addDaysIso(iso: string | null | undefined, days: number): string {
  const match = String(iso || "").match(ISO_DAY) || getLocalTodayIso().match(ISO_DAY)!;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** « 2026-12-28T10:00:00Z » ou « 28/12/2026 » → « 2026-12-28 » ; valeur vide ou illisible → `fallback`. */
export function toIsoDay(value: string | null | undefined, fallback = ""): string {
  const raw = String(value ?? "").trim();
  if (!raw) return fallback;
  if (ISO_DAY.test(raw)) return raw.slice(0, 10);
  const french = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
  if (french) return `${french[3]}-${french[2]}-${french[1]}`;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? fallback : getLocalTodayIso(parsed);
}

/** Une échéance ou une fin de validité ne peut pas précéder la date du document. Retourne le message, ou `null`. */
export function documentDatesError(
  kind: "facture" | "devis",
  date: string | null | undefined,
  secondary: string | null | undefined
): string | null {
  const start = toIsoDay(date);
  const end = toIsoDay(secondary);
  if (!start || !end || end >= start) return null;
  return kind === "facture"
    ? "La date d'échéance ne peut pas précéder la date de la facture."
    : "La date de validité ne peut pas précéder la date du devis.";
}
