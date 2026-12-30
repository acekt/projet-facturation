import { computeTotals } from "@/lib/math-logic";
import type { Invoice, Settings } from "@/lib/store";
import { defaultTaxFlags, editorTaxRates } from "@/lib/utils/document-draft";
import { defaultDueDate } from "@/lib/utils/payment-terms";

const LINES = [
  { description: "Contrôle annuel des installations", quantity: 1, unitPrice: 350_000 },
  { description: "Remplacement de pièces", quantity: 4, unitPrice: 45_000 },
  { description: "Déplacement", quantity: 1, unitPrice: 25_000 },
];

/**
 * Facture d'exemple de l'installation et des paramètres : lignes et client fictifs, mais mêmes calculs, même échéance et
 * même feuille qu'une vraie facture. Elle n'est jamais enregistrée.
 */
export function buildSampleInvoice(settings: Partial<Settings>, number: string, todayIso: string): Invoice {
  const flags = defaultTaxFlags(settings);
  const totals = computeTotals(LINES, 0, editorTaxRates(settings), { applyCss: flags.css, applyTps: flags.tps, applyTva: flags.tva });
  return {
    id: "exemple",
    number,
    clientId: "exemple",
    clientName: "Client d'exemple",
    date: todayIso,
    dueDate: defaultDueDate(todayIso, settings.mentionsLegales),
    subject: "Entretien des locaux",
    status: "UNPAID",
    items: LINES.map((line, index) => ({ ...line, id: `exemple-${index + 1}`, invoiceId: "exemple", total: line.quantity * line.unitPrice })),
    payments: [],
    createdAt: todayIso,
    subtotal: totals.subtotal,
    discount: 0,
    taxBase: totals.taxBase,
    cssAmount: totals.cssAmount,
    tpsAmount: totals.tpsAmount,
    tvaAmount: totals.tvaAmount,
    total: totals.total,
  } as Invoice;
}
