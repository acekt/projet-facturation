import type { Quote } from "@/lib/store";
import { effectiveQuoteStatus } from "@/lib/utils/quote-validity";
import type { InvoicePaymentSummary } from "@/lib/utils/invoice-payment";

/** Filtres et libellés de statut des factures et des devis, partagés par les pages et l'export (ADR-0106). */

export type InvoiceStatusFilter = "all" | "draft" | "unpaid_any" | "PARTIALLY_PAID" | "overdue" | "PAID" | "cancelled";

export const INVOICE_STATUS_FILTERS: ReadonlyArray<{ value: InvoiceStatusFilter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "draft", label: "Brouillons" },
  { value: "unpaid_any", label: "À encaisser" },
  { value: "PARTIALLY_PAID", label: "Partielles" },
  { value: "overdue", label: "En retard" },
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
