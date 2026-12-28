import { computeTotals, type ComputedTotals, type InvoiceItemInput } from "@workspace/database/fiscal";

/**
 * Taux de taxe à afficher sur un document ÉMIS (ADR-0106).
 *
 * Le document garde ses montants, pas ses taux. Afficher le taux actuel des paramètres serait faux dès que le taux
 * change : une facture de 2026 à 18 % réimprimée après un passage à 20 % annoncerait « TVA (20 %) » avec un montant
 * calculé à 18 %. On retrouve donc le taux à partir du montant et de sa base ; le taux des paramètres n'est repris
 * que s'il explique exactement le montant (arrondi au franc près).
 */
export function documentTaxRate(amount: number, base: number, currentRate: number | null | undefined): number {
  const current = Number(currentRate) || 0;
  if (!(base > 0) || !(amount > 0)) return current;
  if (current > 0 && Math.abs((base * current) / 100 - amount) <= 1) return current;
  return Math.round((amount / base) * 1000) / 10;
}

/** « 9,5 % », avec une espace insécable. */
export function formatTaxRate(rate: number): string {
  return `${String(Math.round(rate * 100) / 100).replace(".", ",")}\u00a0%`;
}

/**
 * Remise d'un document. Une facture et un devis l'enregistrent. Un avoir n'a pas cette colonne : celui qui annule une
 * facture remisée la porte dans l'écart entre son HT brut et ce que donnent son total et ses taxes. Sans ce calcul,
 * son « Net HT » affichait le brut et le détail ne donnait plus le total.
 */
export function documentDiscount(doc: TaxableDocument): number {
  if (doc.discount !== null && doc.discount !== undefined) return Math.max(0, Math.round(Number(doc.discount) || 0));
  const subtotal = Number(doc.subtotal) || 0;
  const css = Number(doc.cssAmount) || 0;
  const total = Number(doc.total) || 0;
  const taxBase = Number(doc.taxBase) || 0;
  let gap = 0;
  if (total > 0) gap = subtotal + css + (Number(doc.tpsAmount) || 0) + (Number(doc.tvaAmount) || 0) - total;
  else if (taxBase > 0) gap = subtotal - (taxBase - css);
  // Un franc ou deux d'écart viennent d'un arrondi, pas d'une remise.
  return gap > 2 ? Math.round(gap) : 0;
}

export function documentNetHT(doc: TaxableDocument): number {
  return Math.max(0, Math.round(Number(doc.subtotal) || 0) - documentDiscount(doc));
}

export interface DocumentTaxLine {
  key: "css" | "tps" | "tva";
  label: string;
  amount: number;
}

export interface TaxableDocument {
  subtotal?: number | null;
  discount?: number | null;
  taxBase?: number | null;
  cssAmount?: number | null;
  tpsAmount?: number | null;
  tvaAmount?: number | null;
  total?: number | null;
}

export interface CurrentRates {
  cssRate?: number | null;
  tpsRate?: number | null;
  tvaRate?: number | null;
}

/** Lignes de taxe d'un document, avec le taux réellement appliqué. Une taxe non appliquée n'apparaît pas. */
export function documentTaxLines(doc: TaxableDocument, rates: CurrentRates): DocumentTaxLine[] {
  const netHT = documentNetHT(doc);
  const css = Number(doc.cssAmount) || 0;
  // Base enregistrée d'abord : sur les anciennes factures, la CSS n'entrait pas encore dans la base de la TVA.
  const taxBase = Number(doc.taxBase) || netHT + css;
  const line = (key: DocumentTaxLine["key"], name: string, amount: number, base: number, rate: number | null | undefined) =>
    amount > 0 ? [{ key, label: `${name} (${formatTaxRate(documentTaxRate(amount, base, rate))})`, amount }] : [];
  return [
    ...line("css", "CSS", css, netHT, rates.cssRate ?? 1),
    ...line("tps", "TPS", Number(doc.tpsAmount) || 0, taxBase, rates.tpsRate ?? 9.5),
    ...line("tva", "TVA", Number(doc.tvaAmount) || 0, taxBase, rates.tvaRate ?? 18),
  ];
}

interface CreditedInvoiceAmounts {
  subtotal: number;
  discount?: number | null;
  taxBase?: number | null;
  cssAmount?: number | null;
  tpsAmount?: number | null;
  tvaAmount?: number | null;
}

/**
 * Factures émises avant la cascade actuelle : la CSS s'ajoutait au total sans entrer dans la base de la TPS et de la
 * TVA (base enregistrée = net HT). Leur avoir doit suivre le même calcul, sinon il ne les annule jamais exactement.
 */
export function isCssOutsideTaxBase(invoice: CreditedInvoiceAmounts): boolean {
  const netHT = Math.max(0, (Number(invoice.subtotal) || 0) - (Number(invoice.discount) || 0));
  const css = Number(invoice.cssAmount) || 0;
  const taxBase = Number(invoice.taxBase) || 0;
  return css > 1 && taxBase > 0 && Math.abs(taxBase - netHT) <= 1;
}

/** Taux de calcul : arrondi s'il redonne le montant au franc près, sinon exact (17,82 % et non 17,8 %). */
function appliedRate(amount: number, base: number, currentRate: number): number {
  const rounded = documentTaxRate(amount, base, currentRate);
  if (!(base > 0) || !(amount > 0) || Math.abs((base * rounded) / 100 - amount) <= 1) return rounded;
  return (amount / base) * 100;
}

/** Taux à appliquer à un avoir : ceux de la facture d'origine, retrouvés à partir de ses montants. */
export function creditNoteRates(
  invoice: CreditedInvoiceAmounts,
  settings: { cssRate?: number | null; tpsRate?: number | null; tvaRate?: number | null },
  apply: { applyCss: boolean; applyTps: boolean; applyTva: boolean }
): { cssRate: number; tpsRate: number; tvaRate: number } {
  const netHT = Math.max(0, (Number(invoice.subtotal) || 0) - (Number(invoice.discount) || 0));
  const css = Number(invoice.cssAmount) || 0;
  const base = isCssOutsideTaxBase(invoice) ? netHT : netHT + css;
  return {
    cssRate: apply.applyCss ? appliedRate(css, netHT, settings.cssRate || 1) : 0,
    tpsRate: apply.applyTps ? appliedRate(Number(invoice.tpsAmount) || 0, base, settings.tpsRate || 9.5) : 0,
    tvaRate: apply.applyTva ? appliedRate(Number(invoice.tvaAmount) || 0, base, settings.tvaRate || 18) : 0,
  };
}

/** Montants d'un avoir, avec la même base de calcul que sa facture. Commun au formulaire et au serveur. */
export function computeCreditNoteTotals(
  invoice: CreditedInvoiceAmounts,
  items: InvoiceItemInput[],
  rates: { cssRate: number; tpsRate: number; tvaRate: number }
): ComputedTotals {
  const totals = computeTotals(items, 0, rates);
  if (!isCssOutsideTaxBase(invoice)) return totals;
  const { netHT, cssAmount } = totals;
  const tpsAmount = Math.round((netHT * rates.tpsRate) / 100);
  const tvaAmount = Math.round((netHT * rates.tvaRate) / 100);
  return { ...totals, taxBase: netHT, tpsAmount, tvaAmount, total: netHT + cssAmount + tpsAmount + tvaAmount };
}

/** Plus grand montant HT dont le total TTC ne dépasse pas `targetTTC`. */
export function htForTotal(targetTTC: number, totalFor: (ht: number) => number): number {
  let low = 0;
  let high = Math.max(0, Math.round(targetTTC));
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (totalFor(middle) <= targetTTC) low = middle;
    else high = middle - 1;
  }
  return low;
}
