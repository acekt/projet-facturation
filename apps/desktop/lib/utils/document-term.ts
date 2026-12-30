import { formatDate } from "@/lib/utils";
import { addDaysIso } from "@/lib/utils/iso-date";

/** Délais proposés d'un clic, en jours : règlement d'une facture, validité d'un devis (ADR-0109). */
export const QUICK_TERMS = { facture: [0, 15, 30, 60], devis: [15, 30, 60, 90] } as const;

export type TermKind = keyof typeof QUICK_TERMS;

/** Délai proposé qui correspond à cette fin ; `null` si la date a été choisie autrement. */
export function quickTerm(kind: TermKind, date: string, end: string): number | null {
  if (!date || !end) return null;
  return QUICK_TERMS[kind].find((days) => addDaysIso(date, days) === end) ?? null;
}

/** « Échéance : 30 jours », « Valable jusqu'au 28/01/2027 ». */
export function termLabel(kind: TermKind, date: string, end: string): string {
  const days = quickTerm(kind, date, end);
  if (kind === "devis") {
    if (!end) return "Sans date limite";
    return days === null ? `Valable jusqu'au ${formatDate(end)}` : `Valable ${days} jours`;
  }
  if (days === 0) return "À régler à réception";
  return `Échéance : ${days === null ? formatDate(end) : `${days} jours`}`;
}

/**
 * Nouvelle fin quand la date du document change. « 30 jours » reste « 30 jours » : avant, l'échéance gardait son ancienne
 * date et pouvait même précéder celle de la facture. Une date choisie au calendrier n'est jamais modifiée.
 */
export function followTerm(kind: TermKind, previousDate: string, end: string, nextDate: string): string {
  const days = quickTerm(kind, previousDate, end);
  return days === null || !nextDate ? end : addDaysIso(nextDate, days);
}
