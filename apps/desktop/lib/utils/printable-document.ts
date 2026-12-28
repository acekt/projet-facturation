import type { Client, CreditNote, Invoice, Quote, Settings } from "@/lib/store";
import { displayCreditNoteReason } from "@/lib/utils/credit-note-status";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { documentDiscount, documentNetHT, documentTaxLines, type DocumentTaxLine } from "@/lib/utils/tax-rate";

export type PrintableType = "facture" | "devis" | "avoir";
export type PrintableDocument = Invoice | Quote | CreditNote;

/**
 * Tout ce qu'un document imprimé affiche en plus de ses lignes (ADR-0106). L'aperçu A4 (impression, PDF, partage) et le
 * PDF généré hors Electron en partent tous les deux : ils ne peuvent plus annoncer des montants ou des mentions
 * différents pour la même facture.
 */
export interface PrintableView {
  number: string;
  /** « BROUILLON » ou « ANNULÉE » : un document qui n'est pas dû ne doit pas pouvoir passer pour une facture à payer. */
  mark: string | null;
  client: { name: string; address?: string; phone?: string; email?: string; nif?: string; rccm?: string };
  subject?: string;
  notes?: string;
  dueDate?: string;
  validUntil?: string;
  relatedInvoiceNumber?: string;
  subtotal: number;
  discount: number;
  netHT: number;
  taxes: DocumentTaxLine[];
  total: number;
  /** Règlements d'une facture ; `null` pour un devis ou un avoir. */
  payment: { payments: Invoice["payments"]; paid: number; credited: number; remaining: number } | null;
}

interface PrintableContext {
  settings: Partial<Settings> | null | undefined;
  clients?: Client[];
  invoices?: Invoice[];
  creditNotes?: CreditNote[];
}

const clean = (value: unknown): string | undefined => String(value ?? "").trim() || undefined;

function documentMark(type: PrintableType, status: unknown): string | null {
  const code = String(status ?? "").toUpperCase();
  if (code === "DRAFT" || code === "BROUILLON") return "BROUILLON";
  if (code === "CANCELLED" || code === "ANNULEE" || code === "ANNULE") return type === "facture" ? "ANNULÉE" : "ANNULÉ";
  return null;
}

/**
 * Conditions imprimées. Une facture issue d'un devis ne reprend pas « Proposition commerciale valable 30 jours » :
 * elle porte les conditions de l'entreprise. L'aperçu inventait à la place un texte que le PDF n'avait pas.
 */
function printedNotes(type: PrintableType, notes: string | null | undefined, companyTerms: string | null | undefined): string | undefined {
  const own = clean(notes)?.replace(/date démission/gi, "date d'émission");
  const isQuoteTerm = type === "facture" && own !== undefined && /proposition commerciale valable/i.test(own);
  return (isQuoteTerm ? undefined : own) ?? clean(companyTerms);
}

export function buildPrintableView(data: PrintableDocument, type: PrintableType, context: PrintableContext): PrintableView {
  const doc = data as Partial<Invoice> & Partial<Quote> & Partial<CreditNote> & { client?: Partial<Client> };
  // Par identifiant seulement : deux clients peuvent porter le même nom.
  const client = context.clients?.find((c) => c.id === data.clientId);
  const summary = type === "facture" ? getInvoicePaymentSummary(data as Invoice, context.creditNotes) : null;
  return {
    number: displayDocumentNumber(data.number),
    mark: documentMark(type, data.status),
    client: {
      name: clean(data.clientName) ?? clean(client?.name) ?? "Client",
      address: clean(doc.client?.address) ?? clean(client?.address),
      phone: clean(doc.client?.phone) ?? clean(client?.phone),
      email: clean(doc.clientEmail) ?? clean(doc.client?.email) ?? clean(client?.email),
      nif: clean(doc.client?.nif) ?? clean(client?.nif),
      rccm: clean(doc.client?.rccm) ?? clean(client?.rccm),
    },
    subject: type === "avoir" ? clean(displayCreditNoteReason(doc.reason)) ?? clean(doc.subject) : clean(doc.subject),
    notes: printedNotes(type, doc.notes, context.settings?.mentionsLegales),
    dueDate: type === "facture" ? clean(doc.dueDate) : undefined,
    validUntil: type === "devis" ? clean(doc.validUntil) : undefined,
    relatedInvoiceNumber:
      type === "avoir" ? displayDocumentNumber(resolveCreditNoteInvoiceNumber(data as CreditNote, context.invoices)) : undefined,
    subtotal: Math.round(Number(data.subtotal) || 0),
    discount: documentDiscount(doc),
    netHT: documentNetHT(doc),
    taxes: documentTaxLines(doc, context.settings ?? {}),
    total: Math.round(Number(data.total) || 0),
    payment: summary && {
      payments: (data as Invoice).payments ?? [],
      paid: summary.paid,
      credited: summary.credited,
      remaining: summary.remaining,
    },
  };
}
