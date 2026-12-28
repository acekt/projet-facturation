import { PAYMENT_DELAYS, PAYMENT_MODES } from "@/lib/constants/company";
import { addDaysIso, DEFAULT_DOCUMENT_DELAY_DAYS } from "@/lib/utils/iso-date";

/**
 * Conditions de règlement de l'entreprise (ADR-0106).
 *
 * Le délai et le mode de règlement choisis dans les paramètres vivent dans les mentions légales, sur leur propre
 * ligne. Le délai sert aussi à calculer l'échéance : avant, une facture annonçait « À 60 jours » en pied de page et
 * arrivait pourtant à échéance au bout de 30 jours.
 */
const DELAY_LINE = /^[ \t]*Conditions de règlement[ \t]*:[ \t]*(.*)$/im;
const MODE_LINE = /^[ \t]*Mode de règlement(?: favori)?[ \t]*:[ \t]*(.*)$/im;
/** Ancienne formulation libre : « Paiement à 30 jours à compter de la date d'émission ». */
const DELAY_PHRASE = /à (\d{1,3}) jours( fin de mois)?/i;

type PaymentDelay = (typeof PAYMENT_DELAYS)[number];

const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Délai proposé dans la liste des paramètres ; `null` si les mentions n'en précisent aucun de connu. */
export function readPaymentDelay(mentions: string | null | undefined): PaymentDelay | null {
  const text = mentions || "";
  const line = text.match(DELAY_LINE)?.[1];
  const scope = line ?? text;
  const exact = PAYMENT_DELAYS.find((option) => (line !== undefined ? sameText(line, option) : false));
  if (exact) return exact;
  const phrase = scope.match(DELAY_PHRASE)?.[0];
  if (phrase) return PAYMENT_DELAYS.find((option) => sameText(option, phrase)) ?? null;
  return /comptant/i.test(scope) ? PAYMENT_DELAYS.find((option) => /comptant/i.test(option)) ?? null : null;
}

export function readPaymentMode(mentions: string | null | undefined): string | null {
  const text = mentions || "";
  const line = text.match(MODE_LINE)?.[1];
  return line ? PAYMENT_MODES.find((mode) => sameText(mode, line)) ?? null : null;
}

function writeLine(mentions: string | null | undefined, pattern: RegExp, line: string): string {
  const text = mentions || "";
  // Remplacement par fonction : « $ » dans le texte ne doit pas être interprété.
  if (pattern.test(text)) return text.replace(pattern, () => line);
  return text.trim() ? `${text.trimEnd()}\n${line}` : line;
}

/** Inscrit le délai dans les mentions, sans toucher au reste du texte. */
export function writePaymentDelay(mentions: string | null | undefined, delay: string): string {
  const text = mentions || "";
  // Une phrase libre qui annonce déjà un délai est corrigée sur place : deux délais différents se contrediraient.
  if (!DELAY_LINE.test(text) && DELAY_PHRASE.test(text) && DELAY_PHRASE.test(delay)) {
    return text.replace(DELAY_PHRASE, () => delay.charAt(0).toLowerCase() + delay.slice(1));
  }
  return writeLine(text, DELAY_LINE, `Conditions de règlement : ${delay}`);
}

export function writePaymentMode(mentions: string | null | undefined, mode: string): string {
  return writeLine(mentions, MODE_LINE, `Mode de règlement : ${mode}`);
}

/** Échéance calculée à partir de la date de la facture et du délai de l'entreprise (30 jours s'il n'est pas précisé). */
export function defaultDueDate(date: string | null | undefined, mentions: string | null | undefined): string {
  const scope = (mentions || "").match(DELAY_LINE)?.[1] ?? (mentions || "");
  const phrase = scope.match(DELAY_PHRASE);
  if (!phrase) return addDaysIso(date, /comptant/i.test(scope) ? 0 : DEFAULT_DOCUMENT_DELAY_DAYS);
  const due = addDaysIso(date, Number(phrase[1]));
  if (!phrase[2]) return due;
  const [year, month] = due.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

/** Échéance d'une facture : celle saisie, sinon celle que donne le délai de règlement de l'entreprise. */
export function resolveDueDate(
  date: string | null | undefined,
  dueDate: string | null | undefined,
  mentions: string | null | undefined
): string {
  return String(dueDate ?? "").trim() || defaultDueDate(date, mentions);
}
