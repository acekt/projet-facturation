import type { Invoice, Quote } from "@/lib/store";
import { daysBetween, formatDayInWords } from "@/lib/utils/date-time";
import { effectiveQuoteStatus } from "@/lib/utils/quote-validity";
import type { InvoicePaymentSummary } from "@/lib/utils/invoice-payment";

/** Filtres et libellés de statut des factures et des devis, partagés par les pages et l'export (ADR-0106). */

export type InvoiceStatusFilter = "all" | "draft" | "unpaid_any" | "PARTIALLY_PAID" | "overdue" | "upcoming" | "PAID" | "cancelled";

export const INVOICE_STATUS_FILTERS: ReadonlyArray<{ value: InvoiceStatusFilter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "draft", label: "Brouillons" },
  { value: "unpaid_any", label: "À encaisser" },
  { value: "PARTIALLY_PAID", label: "Partielles" },
  { value: "overdue", label: "En retard" },
  { value: "upcoming", label: "À venir" },
  { value: "PAID", label: "Soldées" },
  { value: "cancelled", label: "Annulées" },
];

export function matchesInvoiceStatus(summary: InvoicePaymentSummary, filter: string): boolean {
  switch (filter) {
    case "draft":
      return summary.kind === "draft";
    case "unpaid_any":
      return summary.kind === "unpaid" || summary.kind === "partial";
    case "PARTIALLY_PAID":
      return summary.kind === "partial";
    case "PAID":
      return summary.kind === "paid";
    case "overdue":
      return summary.isOverdue;
    case "upcoming":
      return (summary.kind === "unpaid" || summary.kind === "partial") && !summary.isOverdue;
    case "cancelled":
      return summary.kind === "cancelled";
    default:
      return true;
  }
}

/** Libellé écrit en toutes lettres (export) : même vocabulaire que les badges. */
export function invoiceStatusLabel(summary: InvoicePaymentSummary): string {
  switch (summary.kind) {
    case "draft":
      return "Brouillon";
    case "cancelled":
      return summary.settledByCreditNote ? "Annulée (avoir)" : "Annulée";
    case "paid":
      return "Soldée";
    case "partial":
      return summary.isOverdue ? "Partielle, en retard" : "Partielle";
    default:
      return summary.isOverdue ? "Non payée, en retard" : "Non payée";
  }
}

export type InvoiceStateKey = "draft" | "cancelled" | "paid" | "partial" | "overdue" | "upcoming";

/**
 * État d'une facture tel qu'il s'affiche dans une liste (ADR-0109) : il dit quand, pas seulement quoi. « Dans 22 jours »
 * ou « 46 jours de retard » se lit sans comparer deux dates.
 */
export function invoiceState(invoice: Pick<Invoice, "dueDate" | "payments">, summary: InvoicePaymentSummary, todayIso: string): { key: InvoiceStateKey; label: string } {
  if (summary.kind === "draft") return { key: "draft", label: "Brouillon" };
  if (summary.kind === "cancelled") return { key: "cancelled", label: "Annulée (avoir)" };
  if (summary.kind === "paid") {
    const last = (invoice.payments ?? []).map((payment) => String(payment.date ?? "").slice(0, 10)).sort().at(-1);
    const day = formatDayInWords(last, todayIso, "short", "");
    return { key: "paid", label: day ? `Soldée le ${day}` : "Soldée" };
  }
  const due = String(invoice.dueDate || "").slice(0, 10);
  const days = due ? daysBetween(todayIso, due) : null;
  if (summary.isOverdue) {
    if (days === null || Number.isNaN(days) || days >= 0) return { key: "overdue", label: "En retard" };
    return { key: "overdue", label: `${-days} jour${days < -1 ? "s" : ""} de retard` };
  }
  if (summary.kind === "partial") return { key: "partial", label: "Partielle" };
  if (days === null || Number.isNaN(days)) return { key: "upcoming", label: "À payer" };
  if (days === 0) return { key: "upcoming", label: "Échéance aujourd'hui" };
  return { key: "upcoming", label: days === 1 ? "Demain" : `Dans ${days} jours` };
}

export type QuoteStatusFilter = "all" | "draft" | "pending" | "CONVERTI" | "REFUSE" | "expired";

export const QUOTE_STATUS_FILTERS: ReadonlyArray<{ value: QuoteStatusFilter; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "draft", label: "Brouillons" },
  { value: "pending", label: "En cours" },
  { value: "CONVERTI", label: "Convertis" },
  { value: "REFUSE", label: "Refusés" },
  { value: "expired", label: "Expirés" },
];

type QuoteLike = { status: string; validUntil?: Quote["validUntil"] | null };

/** Statut réel d'un devis (expiration à la date locale), y compris pour les anciens codes. */
export function quoteStatusFilter(quote: QuoteLike): QuoteStatusFilter {
  const status = effectiveQuoteStatus(String(quote.status || ""), quote.validUntil).toUpperCase();
  if (status === "DRAFT" || status === "BROUILLON") return "draft";
  if (status === "CONVERTI" || status === "INVOICED") return "CONVERTI";
  if (status === "REFUSE" || status === "REJECTED") return "REFUSE";
  if (status === "EXPIRED" || status === "EXPIRE") return "expired";
  return "pending";
}

export function matchesQuoteStatus(quote: QuoteLike, filter: string): boolean {
  return filter === "all" || quoteStatusFilter(quote) === filter;
}

const QUOTE_LABELS: Record<QuoteStatusFilter, string> = {
  all: "",
  draft: "Brouillon",
  pending: "En attente",
  CONVERTI: "Converti",
  REFUSE: "Refusé",
  expired: "Expiré",
};

export function quoteStatusLabel(quote: QuoteLike): string {
  if (String(quote.status).toUpperCase() === "ENVOYE" && quoteStatusFilter(quote) === "pending") return "Envoyé";
  return QUOTE_LABELS[quoteStatusFilter(quote)];
}

export type QuoteStateKey = "draft" | "waiting" | "sent" | "converted" | "refused" | "expired";

/** État d'un devis tel qu'il s'affiche dans une liste (ADR-0109). `validity` : le temps qu'il reste au client. */
export function quoteState(quote: QuoteLike, todayIso: string): { key: QuoteStateKey; label: string; validity?: string } {
  const label = quoteStatusLabel(quote);
  switch (quoteStatusFilter(quote)) {
    case "draft":
      return { key: "draft", label };
    case "CONVERTI":
      return { key: "converted", label };
    case "REFUSE":
      return { key: "refused", label };
    case "expired": {
      const day = formatDayInWords(quote.validUntil, todayIso, "short", "");
      return { key: "expired", label: day ? `Expiré le ${day}` : label };
    }
    default: {
      const days = quote.validUntil ? daysBetween(todayIso, String(quote.validUntil)) : NaN;
      const validity = Number.isNaN(days) ? undefined : days <= 0 ? "Expire aujourd'hui" : days === 1 ? "Expire demain" : `Valable encore ${days} jours`;
      return { key: label === "Envoyé" ? "sent" : "waiting", label, validity };
    }
  }
}
