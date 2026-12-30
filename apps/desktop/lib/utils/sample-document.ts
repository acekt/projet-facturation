import { computeTotals } from "@/lib/math-logic";
import type { CreditNote, Invoice, Quote, Settings } from "@/lib/store";
import { defaultTaxFlags, editorTaxRates } from "@/lib/utils/document-draft";
import { addDaysIso, DEFAULT_DOCUMENT_DELAY_DAYS } from "@/lib/utils/iso-date";
import { defaultDueDate } from "@/lib/utils/payment-terms";
import type { PrintableDocument, PrintableType } from "@/lib/utils/printable-document";

const LINES = [
  { description: "Contrôle annuel des installations", quantity: 1, unitPrice: 350_000 },
  { description: "Remplacement de pièces", quantity: 4, unitPrice: 45_000 },
  { description: "Déplacement", quantity: 1, unitPrice: 25_000 },
];

/** Une des quatre pièces n'a pas été remplacée : l'avoir corrige la facture d'exemple. */
const CREDITED_LINES = [{ ...LINES[1], quantity: 1 }];

function sampleBase(settings: Partial<Settings>, number: string, todayIso: string, lines = LINES) {
  const flags = defaultTaxFlags(settings);
  const totals = computeTotals(lines, 0, editorTaxRates(settings), { applyCss: flags.css, applyTps: flags.tps, applyTva: flags.tva });
  return {
    id: "exemple",
    number,
    clientId: "exemple",
    clientName: "Client d'exemple",
    date: todayIso,
    items: lines.map((line, index) => ({ ...line, id: `exemple-${index + 1}`, invoiceId: "exemple", total: line.quantity * line.unitPrice })),
    createdAt: todayIso,
    subtotal: totals.subtotal,
    discount: 0,
    taxBase: totals.taxBase,
    cssAmount: totals.cssAmount,
    tpsAmount: totals.tpsAmount,
    tvaAmount: totals.tvaAmount,
    total: totals.total,
  };
}

/**
 * Facture d'exemple de l'installation et des paramètres : lignes et client fictifs, mais mêmes calculs, même échéance et
 * même feuille qu'une vraie facture. Elle n'est jamais enregistrée.
 */
export function buildSampleInvoice(settings: Partial<Settings>, number: string, todayIso: string): Invoice {
  return {
    ...sampleBase(settings, number, todayIso),
    dueDate: defaultDueDate(todayIso, settings.mentionsLegales),
    subject: "Entretien des locaux",
    status: "UNPAID",
    payments: [],
  } as Invoice;
}

/** Le même exemple en facture, en devis ou en avoir sur cette facture. */
export function buildSampleDocument(
  type: PrintableType,
  settings: Partial<Settings>,
  numbers: Record<PrintableType, string>,
  todayIso: string
): PrintableDocument {
  if (type === "facture") return buildSampleInvoice(settings, numbers.facture, todayIso);
  if (type === "devis") {
    return {
      ...sampleBase(settings, numbers.devis, todayIso),
      validUntil: addDaysIso(todayIso, DEFAULT_DOCUMENT_DELAY_DAYS),
      subject: "Entretien des locaux",
      status: "EN_ATTENTE",
    } as unknown as Quote;
  }
  return {
    ...sampleBase(settings, numbers.avoir, todayIso, CREDITED_LINES),
    invoiceId: "exemple",
    invoiceNumber: numbers.facture,
    reason: "Erreur de facturation sur la quantité",
    status: "open",
  } as unknown as CreditNote;
}
