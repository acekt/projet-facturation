import type { CreditNote, Invoice } from "@/lib/store";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";

export interface ServiceUsage {
  /** Nombre de factures émises qui contiennent ce service. */
  invoiceCount: number;
  /** Date de la dernière (AAAA-MM-JJ). */
  lastOn: string;
}

/** Combien de factures émises contiennent chaque service. Un brouillon ou une facture annulée ne compte pas. */
export function buildServiceUsage(invoices: Invoice[] = [], creditNotes: CreditNote[] = []): Map<string, ServiceUsage> {
  const notesByInvoice = Map.groupBy(creditNotes, (note) => note.invoiceId);
  const usage = new Map<string, ServiceUsage>();
  for (const invoice of invoices) {
    if (invoice.deletedAt) continue;
    const { kind } = getInvoicePaymentSummary(invoice, notesByInvoice.get(invoice.id));
    if (kind === "draft" || kind === "cancelled") continue;
    const day = String(invoice.date || "").slice(0, 10);
    const ids = new Set((invoice.items ?? []).map((item) => item.serviceId).filter((id): id is string => Boolean(id)));
    for (const id of ids) {
      const known = usage.get(id);
      usage.set(id, { invoiceCount: (known?.invoiceCount ?? 0) + 1, lastOn: known && known.lastOn > day ? known.lastOn : day });
    }
  }
  return usage;
}
