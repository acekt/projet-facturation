// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { CreditNote, Invoice, Quote } from '@/lib/store';
import { computeTotals } from '@/lib/math-logic';
import { buildClientBalances } from '@/lib/utils/client-balance';
import { buildCreditedInvoiceInfo, getEffectiveCreditNoteCategory } from '@/lib/utils/credit-note-status';
import { defaultTaxFlags, draftItemsError, patchDraftItem, stockShortages, storedTaxFlags } from '@/lib/utils/document-draft';
import { displayDocumentNumber, stripTechnicalSuffix } from '@/lib/utils/document-number';
import { invoiceStatusLabel, matchesInvoiceStatus, quoteStatusFilter } from '@/lib/utils/document-status';
import { getInvoicePaymentSummary } from '@/lib/utils/invoice-payment';
import { buildPrintableView } from '@/lib/utils/printable-document';
import { computeCreditNoteTotals, creditNoteRates, documentDiscount, documentNetHT, documentTaxLines, documentTaxRate, htForTotal, isCssOutsideTaxBase } from '@/lib/utils/tax-rate';
import { ShareService } from '@/lib/services/ShareService';

/** Règles partagées par les listes, les fiches, l'impression, le partage et l'export (ADR-0106). */
const TODAY = '2026-12-28';
const RATES = { cssRate: 1, tpsRate: 9.5, tvaRate: 18 };
const NBSP = '\u00a0';

const invoice = (over: Partial<Invoice> = {}): Invoice => {
  const totals = computeTotals([{ quantity: 1, unitPrice: 100_000 }], 0, RATES, { applyCss: true, applyTps: false, applyTva: true });
  return {
    id: 'inv-1', number: 'FAC-001/GM/2026', clientId: 'c1', clientName: 'Client test', date: '2026-12-01', dueDate: '2026-12-31',
    items: [], status: 'UNPAID', payments: [], subtotal: totals.subtotal, discount: 0, taxBase: totals.taxBase,
    cssAmount: totals.cssAmount, tpsAmount: totals.tpsAmount, tvaAmount: totals.tvaAmount, total: totals.total, ...over,
  } as unknown as Invoice;
};
const note = (over: Partial<CreditNote> = {}): CreditNote =>
  ({ id: 'cn-1', number: 'AVR-001/GM/2026', invoiceId: 'inv-1', clientId: 'c1', clientName: 'Client test', date: '2026-12-10', items: [], reason: 'Remise', status: 'applied', subtotal: 10_000, total: 11_918, ...over }) as unknown as CreditNote;
const payment = (amount: number) => ({ id: `p-${amount}`, amount, date: '2026-12-05', method: 'Espèces' }) as never;

describe('Situation de paiement d’une facture', () => {
  it('déduit les paiements et les avoirs actifs, jamais un avoir annulé ou supprimé', () => {
    const inv = invoice({ payments: [payment(50_000)] });
    const summary = getInvoicePaymentSummary(inv, [note(), note({ id: 'cn-2', status: 'cancelled' as never }), note({ id: 'cn-3', deletedAt: '2026-12-11' } as never)], TODAY);
    expect(summary).toMatchObject({ kind: 'partial', paid: 50_000, credited: 11_918, remaining: inv.total - 61_918 });
  });

  it('une facture due aujourd’hui n’est pas en retard, elle l’est le lendemain', () => {
    const inv = invoice({ dueDate: TODAY });
    expect(getInvoicePaymentSummary(inv, [], TODAY).isOverdue).toBe(false);
    expect(getInvoicePaymentSummary(inv, [], '2026-12-29').isOverdue).toBe(true);
  });

  it('un brouillon n’est ni non payé ni en retard, et une facture annulée ne doit plus rien', () => {
    const draft = getInvoicePaymentSummary(invoice({ status: 'DRAFT' as never, dueDate: '2026-01-01' }), [], TODAY);
    expect(draft).toMatchObject({ kind: 'draft', isOverdue: false });
    expect(matchesInvoiceStatus(draft, 'unpaid_any')).toBe(false);
    const cancelled = getInvoicePaymentSummary(invoice({ status: 'CANCELLED' as never, payments: [payment(10)] }), [], TODAY);
    expect(cancelled).toMatchObject({ kind: 'cancelled', remaining: 0, isOverdue: false });
  });

  it('distingue une facture soldée par paiement d’une facture entièrement couverte par un avoir', () => {
    const inv = invoice();
    const byNote = getInvoicePaymentSummary(inv, [note({ total: inv.total })], TODAY);
    expect(invoiceStatusLabel(byNote)).toBe('Annulée (avoir)');
    const mixed = getInvoicePaymentSummary(invoice({ payments: [payment(inv.total - 11_918)] }), [note()], TODAY);
    expect(invoiceStatusLabel(mixed)).toBe('Soldée');
  });

  it('calcule la situation d’un client avec les mêmes règles', () => {
    const inv = invoice({ payments: [payment(50_000)] });
    const balances = buildClientBalances(
      [inv, invoice({ id: 'inv-2', status: 'DRAFT' as never }), invoice({ id: 'inv-3', status: 'CANCELLED' as never })],
      [note()]
    );
    expect(balances.get('c1')).toMatchObject({ invoiceCount: 1, invoiced: inv.total - 11_918, paid: 50_000, remaining: inv.total - 61_918, credit: 0 });
  });

  it('dit ce qui est en retard chez un client, et quand il a été facturé pour la dernière fois', () => {
    const late = invoice({ dueDate: '2020-01-31', date: '2020-01-01', payments: [payment(20_000)] });
    const later = invoice({ id: 'inv-2', date: '2020-06-15', dueDate: '2999-12-31' });
    const balance = buildClientBalances([late, later, invoice({ id: 'inv-3', status: 'DRAFT' as never, date: '2020-09-01' })], []).get('c1');
    expect(balance).toMatchObject({ invoiceCount: 2, overdue: late.total - 20_000, remaining: late.total + later.total - 20_000, lastInvoiceOn: '2020-06-15' });
  });

  it('explique un encaissé supérieur au facturé : crédit du client, ou remboursement déduit', () => {
    const inv = invoice();
    inv.payments = [payment(inv.total)];
    const net = inv.total - 11_918;
    const kept = note({ reason: '[Crédit client] Remise', status: 'open' as never });
    expect(buildClientBalances([inv], [kept]).get('c1')).toMatchObject({ invoiceCount: 1, invoiced: net, paid: inv.total, remaining: 0, credit: 11_918 });
    const refunded = note({ reason: 'Remise — Remboursement effectué', status: 'applied' as never });
    expect(buildClientBalances([inv], [refunded]).get('c1')).toMatchObject({ invoiceCount: 1, invoiced: net, paid: net, remaining: 0, credit: 0 });
  });
});

describe('Devis et avoirs', () => {
  it('un devis en attente dont la validité est passée est expiré', () => {
    expect(quoteStatusFilter({ status: 'EN_ATTENTE', validUntil: '2020-01-01' } as Quote)).toBe('expired');
    expect(quoteStatusFilter({ status: 'CONVERTI', validUntil: '2020-01-01' } as Quote)).toBe('CONVERTI');
  });

  it('un avoir ouvert sur une facture sans trop-perçu est imputé, pas « à rembourser »', () => {
    const open = note({ status: 'open' as never });
    const info = buildCreditedInvoiceInfo([invoice()], [open]).get('inv-1');
    expect(getEffectiveCreditNoteCategory(open, info)).toBe('applied');
    const paid = invoice();
    paid.payments = [payment(paid.total)];
    expect(getEffectiveCreditNoteCategory(open, buildCreditedInvoiceInfo([paid], [open]).get('inv-1'))).toBe('open');
  });
});

describe('Taxes affichées', () => {
  it('retrouve le taux appliqué à l’émission quand celui des paramètres a changé', () => {
    const inv = invoice();
    expect(documentTaxLines(inv, { ...RATES, tvaRate: 20 }).map((t) => t.label)).toEqual([`CSS (1${NBSP}%)`, `TVA (18${NBSP}%)`]);
    expect(documentTaxRate(18_180, 101_000, 18)).toBe(18);
  });

  it('ancienne facture (TVA calculée sans la CSS) : ni remise inventée ni taux faux', () => {
    const old = { subtotal: 100_000, discount: 0, taxBase: 100_000, cssAmount: 1_000, tpsAmount: 0, tvaAmount: 18_000, total: 119_000 };
    expect(documentDiscount(old)).toBe(0);
    expect(documentTaxLines(old, RATES).map((t) => t.label)).toEqual([`CSS (1${NBSP}%)`, `TVA (18${NBSP}%)`]);
  });

  it('un avoir retrouve la remise de sa facture dans son total', () => {
    const totals = computeTotals([{ quantity: 1, unitPrice: 100_000 }], 10_000, RATES, { applyCss: true, applyTps: false, applyTva: true });
    const creditNote = { subtotal: 100_000, taxBase: totals.taxBase, cssAmount: totals.cssAmount, tpsAmount: 0, tvaAmount: totals.tvaAmount, total: totals.total };
    expect(documentDiscount(creditNote)).toBe(10_000);
    expect(documentNetHT(creditNote)).toBe(90_000);
  });

  it('un avoir reprend les taux de la facture, pas ceux du jour', () => {
    const inv = invoice();
    expect(creditNoteRates(inv, { ...RATES, tvaRate: 20 }, { applyCss: true, applyTps: false, applyTva: true })).toEqual({ cssRate: 1, tpsRate: 0, tvaRate: 18 });
  });

  // 204 des 232 factures de la base de travail ont été émises avec ce calcul.
  it.each([10_000_000, 1_234_567, 333])('l’avoir total d’une ancienne facture de %i FCFA HT l’annule au franc près', (ht) => {
    const css = Math.round(ht * 0.01);
    const tva = Math.round(ht * 0.18);
    const old = { subtotal: ht, discount: 0, taxBase: ht, cssAmount: css, tpsAmount: 0, tvaAmount: tva, total: ht + css + tva };
    expect(isCssOutsideTaxBase(old)).toBe(true);
    const rates = creditNoteRates(old, { ...RATES, tvaRate: 20 }, { applyCss: true, applyTps: false, applyTva: true });
    const credit = computeCreditNoteTotals(old, [{ quantity: 1, unitPrice: ht }], rates);
    expect(credit.total).toBe(old.total);
    expect(documentTaxLines(credit, RATES).map((t) => t.amount)).toEqual([css, tva]);
    expect(htForTotal(old.total, (unitPrice) => computeCreditNoteTotals(old, [{ quantity: 1, unitPrice }], rates).total)).toBe(ht);
  });

  it('un avoir total reste exact quand le taux des paramètres a changé depuis', () => {
    const totals = computeTotals([{ quantity: 1, unitPrice: 98_765_432 }], 0, { cssRate: 1, tpsRate: 0, tvaRate: 17.25 });
    const rates = creditNoteRates(totals, RATES, { applyCss: true, applyTps: false, applyTva: true });
    expect(computeCreditNoteTotals(totals, [{ quantity: 1, unitPrice: 98_765_432 }], rates).total).toBe(totals.total);
  });

  it('propose les taxes du régime : aucune pour une entreprise exonérée, TPS seule au régime TPS', () => {
    expect(defaultTaxFlags({ tvaRate: 18, cssRate: 1, tpsRate: 0 })).toEqual({ css: true, tps: false, tva: true });
    expect(defaultTaxFlags({ tvaRate: 0, cssRate: 0, tpsRate: 9.5 })).toEqual({ css: false, tps: true, tva: false });
    expect(defaultTaxFlags({ tvaRate: 0, cssRate: 0, tpsRate: 0 })).toEqual({ css: false, tps: false, tva: false });
    expect(storedTaxFlags({ subtotal: 0 }, { tvaRate: 0, cssRate: 0, tpsRate: 9.5 }).tps).toBe(true);
  });
});

describe('Numéros affichés', () => {
  it.each([
    ['DEV-101/GM/2026-E8EA', 'DEV-101/GM/2026'],
    ['FAC-2026-004-9B3F', 'FAC-2026-004'],
    ['PRO-2026-1234-CDEF0123', 'PRO-2026-1234'],
    ['FAC-2026-0001', 'FAC-2026-0001'],
    ['FAC-012-2026', 'FAC-012-2026'],
    ['REC-28122026-1234', 'REC-28122026-1234'],
    ['', 'Sans numéro'],
  ])('%s → %s', (raw, shown) => expect(displayDocumentNumber(raw)).toBe(shown));

  it('nettoie aussi un numéro au milieu d’une phrase', () => {
    expect(stripTechnicalSuffix('Règlement de FAC-012/GM/2026-E8EA (solde)')).toBe('Règlement de FAC-012/GM/2026 (solde)');
  });
});

describe('Lignes en cours de saisie', () => {
  const services = [
    { id: 's1', name: 'Extincteur', unitPrice: 25_000, trackStock: 1, stockQuantity: 3 },
    { id: 's2', name: 'Conseil', unitPrice: 50_000, trackStock: 0, stockQuantity: 0 },
  ] as never[];
  const line = (over = {}) => ({ id: 'l1', serviceId: 's1', description: 'Extincteur', quantity: 1, unitPrice: 25_000, total: 25_000, ...over });

  it('recalcule le total et refuse les valeurs négatives', () => {
    expect(patchDraftItem(line(), 'quantity', 2.5, services).total).toBe(62_500);
    expect(patchDraftItem(line(), 'quantity', -4, services).quantity).toBe(0);
  });

  it('dit quelle ligne corriger', () => {
    expect(draftItemsError([], services)).toMatch(/au moins une prestation/);
    expect(draftItemsError([line({ quantity: 0 })], services)).toMatch(/^Ligne 1 : la quantité/);
    expect(draftItemsError([line({ quantity: 1.5 })], services)).toMatch(/nombre entier/);
    expect(draftItemsError([line(), line({ id: 'l2' })], services)).toMatch(/^Ligne 2 : cette prestation figure déjà à la ligne 1/);
    expect(draftItemsError([line({ serviceId: 's2', description: 'Conseil', quantity: 1.5 })], services)).toBeNull();
  });

  it('signale le stock insuffisant des seuls articles suivis', () => {
    expect(stockShortages([line({ quantity: 5 }), line({ id: 'l2', serviceId: 's2', description: 'Conseil', quantity: 99 })], services)).toEqual([
      { name: 'Extincteur', requested: 5, available: 3 },
    ]);
  });
});

describe('Document imprimé et message envoyé', () => {
  it('annoncent le même reste à payer, avoirs déduits', () => {
    const inv = invoice({ payments: [payment(50_000)] });
    const view = buildPrintableView(inv, 'facture', { settings: RATES, creditNotes: [note()] });
    expect(view.payment).toMatchObject({ paid: 50_000, credited: 11_918, remaining: inv.total - 61_918 });
    const message = ShareService.generateDocumentMessage(inv, 'invoice', 'Société test', 'email', { creditNotes: [note()], rates: RATES });
    const spaced = message.replace(/[\u00a0\u202f]/g, ' ');
    expect(spaced).toContain('Avoirs déduits');
    expect(spaced).toContain((inv.total - 61_918).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' '));
  });

  it('marque un brouillon et une facture annulée', () => {
    expect(buildPrintableView(invoice({ status: 'DRAFT' as never }), 'facture', { settings: RATES }).mark).toBe('BROUILLON');
    expect(buildPrintableView(invoice({ status: 'CANCELLED' as never }), 'facture', { settings: RATES }).mark).toBe('ANNULÉE');
    expect(buildPrintableView(invoice(), 'facture', { settings: RATES }).mark).toBeNull();
  });

  it('une facture issue d’un devis porte les conditions de l’entreprise, pas la validité du devis', () => {
    const settings = { ...RATES, mentionsLegales: 'Paiement à 60 jours.' } as never;
    const doc = invoice({ notes: 'Proposition commerciale valable 30 jours.' } as never);
    expect(buildPrintableView(doc, 'facture', { settings }).notes).toBe('Paiement à 60 jours.');
    expect(buildPrintableView(doc as never, 'devis', { settings }).notes).toBe('Proposition commerciale valable 30 jours.');
    expect(buildPrintableView(invoice({ notes: 'Livraison offerte' } as never), 'facture', { settings }).notes).toBe('Livraison offerte');
  });

  it('ne prend pas les coordonnées d’un homonyme', () => {
    const clients = [{ id: 'autre', name: 'Client test', phone: '011 00 00 00' }] as never[];
    expect(buildPrintableView(invoice(), 'facture', { settings: RATES, clients }).client).toMatchObject({ name: 'Client test', phone: undefined });
  });
});
