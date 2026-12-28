import type { Invoice, Quote, CreditNote, Client, Service } from "@/lib/store";
import { getLocalTodayIso } from "@/lib/utils";
import { isKeptAsCredit } from "@/lib/utils/credit-note-status";

/**
 * Prédicat canonique : Facture en attente de paiement (à encaisser)
 * Règle : Non supprimée, statut hors DRAFT/CANCELLED/PAID, et reste à payer net d'avoirs > 0.
 */
export function isInvoicePendingPayment(invoice: Invoice, creditNotes: CreditNote[] = []): boolean {
  if (invoice.deletedAt) return false;
  const status = (invoice.status || "").toUpperCase();
  if (["DRAFT", "BROUILLON", "CANCELLED", "ANNULEE", "PAID", "PAYEE"].includes(status)) {
    return false;
  }

  const paid = (invoice.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0);
  const credited = creditNotes
    .filter((c) => c.invoiceId === invoice.id && !c.deletedAt && (c.status || "").toLowerCase() !== "cancelled")
    .reduce((sum, c) => sum + (c.total || 0), 0);

  const netRemaining = Math.max(0, (invoice.total || 0) - paid - credited);
  return netRemaining > 0;
}

/**
 * Calcul du reste à payer net d'une facture
 */
export function getInvoiceNetRemaining(invoice: Invoice | null, creditNotes: CreditNote[] = []): number {
  if (!invoice || invoice.deletedAt) return 0;
  const status = (invoice.status || "").toUpperCase();
  if (["CANCELLED", "ANNULEE"].includes(status)) return 0;

  const paid = (invoice.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0);
  const credited = creditNotes
    .filter((c) => c.invoiceId === invoice.id && !c.deletedAt && (c.status || "").toLowerCase() !== "cancelled")
    .reduce((sum, c) => sum + (c.total || 0), 0);

  return Math.max(0, (invoice.total || 0) - paid - credited);
}

/**
 * Nombre de factures à encaisser (utilisé par Sidebar, Onglet Invoices, Dashboard)
 */
export function getUnpaidInvoicesCount(invoices: Invoice[] = [], creditNotes: CreditNote[] = []): number {
  return invoices.filter((inv) => isInvoicePendingPayment(inv, creditNotes)).length;
}

/**
 * Total des factures actives (hors soft-delete)
 */
export function getActiveInvoicesCount(invoices: Invoice[] = []): number {
  return invoices.filter((i) => !i.deletedAt).length;
}

/**
 * Prédicat canonique : Devis en attente de validation / conversion
 * Règle : Non supprimé, statut hors DRAFT/CONVERTI/REFUSE/EXPIRE/CANCELLED, et validUntil >= today (ou non spécifié)
 */
export function isPendingQuote(quote: Quote, todayStr?: string): boolean {
  if (quote.deletedAt) return false;
  const status = (quote.status || "").toUpperCase();
  if (
    [
      "DRAFT",
      "BROUILLON",
      "CONVERTI",
      "REFUSE",
      "EXPIRE",
      "EXPIRED",
      "REJECTED",
      "INVOICED",
      "ARCHIVED",
      "CANCELLED",
    ].includes(status)
  ) {
    return false;
  }

  const today = todayStr || getLocalTodayIso();
  if (quote.validUntil && quote.validUntil < today) {
    return false;
  }

  return true;
}

/**
 * Nombre de devis en attente
 */
export function getPendingQuotesCount(quotes: Quote[] = [], todayStr?: string): number {
  return quotes.filter((q) => isPendingQuote(q, todayStr)).length;
}

/**
 * Total des devis actifs
 */
export function getActiveQuotesCount(quotes: Quote[] = []): number {
  return quotes.filter((q) => !q.deletedAt).length;
}

/**
 * Total des avoirs actifs
 */
export function getActiveCreditNotesCount(creditNotes: CreditNote[] = []): number {
  return creditNotes.filter((c) => !c.deletedAt).length;
}

/**
 * Prédicat canonique : Avoir en attente d'imputation / remboursement (statut 'open')
 */
export function isOpenCreditNote(creditNote: CreditNote): boolean {
  if (creditNote.deletedAt) return false;
  const status = (creditNote.status || "").toLowerCase();
  return ["open", "pending", "en_attente", "a_rembourser"].includes(status);
}

/**
 * Trop-perçu d'une facture : paiements + avoirs − total TTC (0 si le client n'a pas payé plus que le net dû).
 * Mission 09, lot 1 (C2).
 */
export function getInvoiceOverpayment(invoice: Invoice, creditNotes: CreditNote[] = []): number {
  const paid = (invoice.payments || []).reduce((sum, p) => sum + (p.amount || 0), 0);
  const credited = creditNotes
    .filter((c) => c.invoiceId === invoice.id && !c.deletedAt && (c.status || "").toLowerCase() !== "cancelled")
    .reduce((sum, c) => sum + (c.total || 0), 0);
  return Math.max(0, Math.round(paid + credited - (invoice.total || 0)));
}

/**
 * Prédicat canonique : avoir dont le REMBOURSEMENT est réellement dû (mission 09, lot 1, C2).
 * Un avoir ouvert sur une facture non soldée réduit ce que le client doit : il est « imputé », pas « à rembourser ».
 * Seul le trop-perçu (paiements + avoirs > total) donne lieu à un remboursement, que le serveur plafonne.
 * Un trop-perçu gardé en crédit à la demande du client n'est pas une somme à rendre (ADR-0106).
 */
export function isCreditNoteRefundDue(creditNote: CreditNote, invoices: Invoice[] = [], creditNotes: CreditNote[] = []): boolean {
  if (!isOpenCreditNote(creditNote) || isKeptAsCredit(creditNote.reason)) return false;
  const invoice = invoices.find((i) => i.id === creditNote.invoiceId);
  if (!invoice) return false;
  return getInvoiceOverpayment(invoice, creditNotes) > 0;
}

/** Somme due au client pour un avoir : le trop-perçu de sa facture, sans dépasser l'avoir (même plafond que le serveur). */
export function getCreditNoteRefundAmount(creditNote: CreditNote, invoices: Invoice[] = [], creditNotes: CreditNote[] = []): number {
  const invoice = invoices.find((i) => i.id === creditNote.invoiceId);
  if (!invoice || !isOpenCreditNote(creditNote)) return 0;
  return Math.min(Math.round(creditNote.total || 0), getInvoiceOverpayment(invoice, creditNotes));
}

/** Total à rembourser : deux avoirs sur la même facture ne comptent pas deux fois le même trop-perçu. */
export function getTotalRefundDue(invoices: Invoice[] = [], creditNotes: CreditNote[] = []): number {
  const byInvoice = new Map<string, number>();
  for (const note of creditNotes) {
    if (isOpenCreditNote(note) && note.invoiceId && !isKeptAsCredit(note.reason)) {
      byInvoice.set(note.invoiceId, (byInvoice.get(note.invoiceId) || 0) + Math.round(note.total || 0));
    }
  }
  let total = 0;
  for (const invoice of invoices) {
    const open = byInvoice.get(invoice.id);
    if (open) total += Math.min(open, getInvoiceOverpayment(invoice, creditNotes));
  }
  return total;
}

/**
 * Nombre d'avoirs en attente d'imputation ou de remboursement
 */
export function getOpenCreditNotesCount(creditNotes: CreditNote[] = []): number {
  return creditNotes.filter((c) => isOpenCreditNote(c)).length;
}

/**
 * Total des clients actifs
 */
export function getActiveClientsCount(clients: Client[] = []): number {
  return clients.filter((c) => !c.deletedAt).length;
}

/**
 * Total des services actifs
 */
export function getActiveServicesCount(services: Service[] = []): number {
  return services.filter((s) => !(s as any).deletedAt).length;
}

/**
 * Total des références suivies en stock
 */
export function getActiveStockCatalogCount(catalog: any[] = [], services: Service[] = []): number {
  if (catalog && catalog.length > 0) return catalog.length;
  return services.filter((s) => Boolean(s.trackStock) && !(s as any).deletedAt).length;
}

