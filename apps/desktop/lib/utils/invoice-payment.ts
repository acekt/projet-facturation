import type { CreditNote, Invoice } from "@/lib/store";
import { getLocalTodayIso } from "@/lib/utils";

/**
 * État de paiement d'une facture (ADR-0106). Une seule règle pour la liste, la fiche, les filtres et les badges :
 *  - un brouillon n'est pas « Non payé », il n'est pas encore dû ;
 *  - un avoir annulé ne compte pas ;
 *  - une facture due aujourd'hui n'est pas en retard (comparaison de dates locales, sans heure).
 */
export type InvoicePaymentKind = "draft" | "cancelled" | "paid" | "partial" | "unpaid";

export interface InvoicePaymentSummary {
  kind: InvoicePaymentKind;
  paid: number;
  credited: number;
  /** Reste à payer, avoirs déduits. Toujours 0 pour une facture annulée. */
  remaining: number;
  /** Facture soldée uniquement par avoir, sans aucun paiement. */
  settledByCreditNote: boolean;
  isOverdue: boolean;
  /** Part couverte par les paiements et les avoirs, de 0 à 100. */
  progress: number;
}

export function isActiveCreditNote(note: Pick<CreditNote, "status" | "deletedAt">): boolean {
  const status = String(note.status || "").toLowerCase();
  return !note.deletedAt && status !== "cancelled" && status !== "annule";
}

export function getInvoicePaymentSummary(
  invoice: Invoice,
  creditNotes: CreditNote[] = [],
  todayIso: string = getLocalTodayIso()
): InvoicePaymentSummary {
  const total = Math.round(invoice.total || 0);
  const paid = (invoice.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0);
  const credited = creditNotes
    .filter((note) => note.invoiceId === invoice.id && isActiveCreditNote(note))
    .reduce((sum, note) => sum + (note.total || 0), 0);
  const status = String(invoice.status || "").toUpperCase();
  const isDraft = status === "DRAFT" || status === "BROUILLON";
  const isCancelled = status === "CANCELLED" || status === "ANNULEE" || status === "ANNULÉE";
  const remaining = isCancelled ? 0 : Math.max(0, total - paid - credited);
  const settledByCreditNote = !isDraft && remaining === 0 && credited > 0 && paid === 0;
  const progress = total > 0 ? Math.min(100, Math.round(((paid + credited) / total) * 100)) : 0;

  let kind: InvoicePaymentKind;
  if (isDraft) kind = "draft";
  else if (isCancelled || settledByCreditNote) kind = "cancelled";
  else if (remaining === 0) kind = "paid";
  else if (paid + credited > 0) kind = "partial";
  else kind = "unpaid";

  const due = String(invoice.dueDate || "").slice(0, 10);
  const isOverdue = (kind === "unpaid" || kind === "partial") && (status === "OVERDUE" || (due !== "" && due < todayIso));

  return { kind, paid, credited, remaining, settledByCreditNote, isOverdue, progress };
}
