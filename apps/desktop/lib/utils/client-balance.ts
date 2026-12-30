import type { CreditNote, Invoice } from "@/lib/store";
import { isOpenCreditNote } from "@/lib/utils/counters";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";

/**
 * Situation d'un client (ADR-0106). Une seule règle pour la liste et la fiche : factures émises et non annulées,
 * avoirs déduits. Avant, les cartes affichaient un « chiffre d'affaires » limité aux factures entièrement payées
 * (une facture payée à 90 % comptait pour zéro), et la fiche un autre montant.
 */
export interface ClientBalance {
  invoiceCount: number;
  /** Montant facturé TTC, avoirs déduits. */
  invoiced: number;
  /** Encaissé, remboursements déduits. */
  paid: number;
  remaining: number;
  /** Part du reste à payer dont l'échéance est dépassée. */
  overdue: number;
  /** Trop-perçu que l'entreprise doit encore au client : avoir à rembourser ou gardé en crédit. */
  credit: number;
  /** Date de la dernière facture émise, « AAAA-MM-JJ ». Vide sans facture. */
  lastInvoiceOn: string;
}

export const EMPTY_CLIENT_BALANCE: ClientBalance = { invoiceCount: 0, invoiced: 0, paid: 0, remaining: 0, overdue: 0, credit: 0, lastInvoiceOn: "" };

export function buildClientBalances(invoices: Invoice[] = [], creditNotes: CreditNote[] = []): Map<string, ClientBalance> {
  const notesByInvoice = new Map<string, CreditNote[]>();
  for (const note of creditNotes) {
    const list = notesByInvoice.get(note.invoiceId);
    if (list) list.push(note);
    else notesByInvoice.set(note.invoiceId, [note]);
  }

  const balances = new Map<string, ClientBalance>();
  for (const invoice of invoices) {
    if (invoice.deletedAt) continue;
    const summary = getInvoicePaymentSummary(invoice, notesByInvoice.get(invoice.id));
    if (summary.kind === "draft" || summary.kind === "cancelled") continue;
    const current = balances.get(invoice.clientId) ?? { ...EMPTY_CLIENT_BALANCE };
    current.invoiceCount += 1;
    current.invoiced += Math.max(0, Math.round(invoice.total || 0) - Math.round(summary.credited));
    // Un avoir sur une facture déjà payée crée un trop-perçu. Tant que l'avoir est ouvert, il reste dû au client ;
    // soldé (remboursé), il sort de l'encaissé. Sans cela, la fiche affichait plus d'encaissé que de facturé.
    const overpaid = Math.max(0, Math.round(summary.paid + summary.credited) - Math.round(invoice.total || 0));
    const openNotes = (notesByInvoice.get(invoice.id) ?? []).filter(isOpenCreditNote);
    const credit = Math.min(overpaid, openNotes.reduce((sum, note) => sum + Math.round(note.total || 0), 0));
    current.paid += Math.round(summary.paid) - (overpaid - credit);
    current.credit += credit;
    current.remaining += Math.round(summary.remaining);
    if (summary.isOverdue) current.overdue += Math.round(summary.remaining);
    const issuedOn = String(invoice.date || "").slice(0, 10);
    if (issuedOn > current.lastInvoiceOn) current.lastInvoiceOn = issuedOn;
    balances.set(invoice.clientId, current);
  }
  return balances;
}
