/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : Paiements (W27, W28) et Avoirs (W29 à W31).
 * Attendus : paiement ≤ reste dû ; statut recalculé (partielle, payée) ; écriture IN au livre liée au paiement ;
 * avoirs plafonnés au montant de la facture (ADR-0036, 0057) ; réintégration du stock par avoir (W33) ;
 * aucun avoir sur facture annulée ; isolation. Les points sans règle écrite sont des constats.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { createPayment, deletePayment, getInvoicePaymentHistory } from '@/app/actions/payment.actions';
import { createCreditNote, refundCreditNoteAction, deleteCreditNote } from '@/app/actions/credit-note.actions';
import { deleteInvoice } from '@/app/actions/invoice.actions';
import { ACTORS, actAs, count, recordEvidence, seedBaseline } from '../harness/fixtures';
import { invoiceRow, newInvoice, stockOf, trackedService } from './_helpers';

const LOT = 'lot-1b-paiements-avoirs';
type PayInput = Parameters<typeof createPayment>[0];
const pay = (invoiceId: string, amount: number, extra: Partial<PayInput> = {}): PayInput =>
  ({ invoiceId, amount, paymentMethod: 'Espèces', date: '2026-11-19', ...extra }) as PayInput;
const paidOf = (id: string) => (db.prepare('SELECT COALESCE(SUM(amount),0) AS t FROM payments WHERE invoiceId = ? AND deletedAt IS NULL').get(id) as { t: number }).t;
const item = (unitPrice: number, quantity = 1) => [{ description: 'Prestation', quantity, unitPrice }];

describe('Lot 1B — Paiements et avoirs', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('P-01 paiement partiel puis solde : statuts, écritures au livre liées', async () => {
    const inv = await newInvoice(ACTORS.userA, item(100_000));
    await actAs(ACTORS.userA);
    const p1 = await createPayment(pay(inv.id, 40_000));
    const s1 = invoiceRow(inv.id).status;
    const p2 = await createPayment(pay(inv.id, inv.total - 40_000));
    const s2 = invoiceRow(inv.id).status;
    const livre = count(`SELECT COUNT(*) AS c FROM ledger_entries WHERE linkedInvoiceId = ? AND type = 'IN' AND deletedAt IS NULL`, inv.id);
    recordEvidence(LOT, 'P-01', { total: inv.total, p1: p1.success, s1, p2: p2.success, s2, livre });
    expect(p1.success && p2.success).toBe(true);
    expect(s1).toBe('PARTIALLY_PAID');
    expect(s2).toBe('PAID');
    expect(livre).toBe(2);
  });

  it('P-02 trop-perçu, montant nul ou négatif : refus, rien n’est écrit', async () => {
    const inv = await newInvoice(ACTORS.userA, item(50_000));
    await actAs(ACTORS.userA);
    const cas = { tropPercu: await createPayment(pay(inv.id, inv.total + 1)), nul: await createPayment(pay(inv.id, 0)), negatif: await createPayment(pay(inv.id, -500)) };
    recordEvidence(LOT, 'P-02', { cas: Object.fromEntries(Object.entries(cas).map(([k, v]) => [k, v.success ? 'ACCEPTÉ' : v.error])), paye: paidOf(inv.id) });
    for (const v of Object.values(cas)) expect(v.success).toBe(false);
    expect(paidOf(inv.id)).toBe(0);
  });

  it('P-03 paiements simultanés dépassant le total : un seul accepté', async () => {
    const inv = await newInvoice(ACTORS.userA, item(100_000));
    await actAs(ACTORS.userA);
    const part = Math.round(inv.total * 0.6);
    const res = await Promise.all([createPayment(pay(inv.id, part)), createPayment(pay(inv.id, part))]);
    recordEvidence(LOT, 'P-03', { res: res.map((r) => r.success), paye: paidOf(inv.id), total: inv.total });
    expect(paidOf(inv.id)).toBeLessThanOrEqual(inv.total);
  });

  it('P-04 paiement d’un brouillon ou d’une facture annulée : refusé', async () => {
    const brouillon = await newInvoice(ACTORS.userA, item(30_000), { status: 'draft' });
    const annulee = await newInvoice(ACTORS.userA, item(30_000));
    await actAs(ACTORS.adminA);
    await deleteInvoice(annulee.id);
    const surBrouillon = await createPayment(pay(brouillon.id, 10_000));
    const surAnnulee = await createPayment(pay(annulee.id, 10_000));
    recordEvidence(LOT, 'P-04', { surBrouillon: surBrouillon.success ? `ACCEPTÉ → statut ${invoiceRow(brouillon.id).status}` : surBrouillon.error, surAnnulee: surAnnulee.success ? 'ACCEPTÉ' : surAnnulee.error });
    expect(surBrouillon.success).toBe(false);
    expect(surAnnulee.success).toBe(false);
  });

  it('P-05 constat : un user encaisse une facture créée par un autre utilisateur', async () => {
    const inv = await newInvoice(ACTORS.adminA, item(20_000));
    await actAs(ACTORS.userA);
    const r = await createPayment(pay(inv.id, 5_000));
    recordEvidence(LOT, 'P-05', { r });
    // Mission 09, lot 4 (décision du 2026-11-24) : tout opérateur encaisse n'importe quelle facture émise.
    expect(r.success).toBe(true);
  });

  it('P-06 suppression d’un paiement (sans écran) : admin seul, statut recalculé, écriture du livre retirée', async () => {
    const inv = await newInvoice(ACTORS.userA, item(60_000));
    await actAs(ACTORS.userA);
    const p = await createPayment(pay(inv.id, inv.total));
    const pid = p.success ? p.data.id : '';
    const parUser = await deletePayment(pid, 'Erreur de saisie');
    await actAs(ACTORS.adminA);
    // Mission 09, lot 4 : l'annulation exige un motif.
    const sansMotif = await deletePayment(pid);
    expect(sansMotif.success).toBe(false);
    const parAdmin = await deletePayment(pid, 'Erreur de saisie');
    const livreActif = count(`SELECT COUNT(*) AS c FROM ledger_entries WHERE linkedPaymentId = ? AND deletedAt IS NULL`, pid);
    const hist = await getInvoicePaymentHistory(inv.id);
    recordEvidence(LOT, 'P-06', { parUser, parAdmin, statut: invoiceRow(inv.id).status, livreActif, historique: hist.success ? (hist.data as unknown[]).length : hist.error });
    expect(parUser.success).toBe(false);
    expect(parAdmin.success).toBe(true);
    expect(invoiceRow(inv.id).status).toBe('UNPAID');
    expect(livreActif).toBe(0);
  });

  it('P-07 isolation : paiement sur la facture d’une autre organisation refusé', async () => {
    const inv = await newInvoice(ACTORS.userA, item(10_000));
    await actAs(ACTORS.adminB);
    const r = await createPayment(pay(inv.id, 1_000));
    recordEvidence(LOT, 'P-07', { r, paye: paidOf(inv.id) });
    expect(r.success).toBe(false);
    expect(paidOf(inv.id)).toBe(0);
  });

  it('A-01 avoirs : plafond cumulé respecté, dépassement refusé', async () => {
    const inv = await newInvoice(ACTORS.userA, item(10_000, 10));
    await actAs(ACTORS.userA);
    const a1 = await createCreditNote({ invoiceId: inv.id, reason: 'Retour partiel', items: [{ description: 'Retour', quantity: 6, unitPrice: 10_000 }] });
    const a2 = await createCreditNote({ invoiceId: inv.id, reason: 'Dépassement', items: [{ description: 'Retour', quantity: 5, unitPrice: 10_000 }] });
    const credite = (db.prepare('SELECT COALESCE(SUM(total),0) AS t FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL').get(inv.id) as { t: number }).t;
    const numero = a1.success ? (a1.data as { number?: string }).number : null;
    recordEvidence(LOT, 'A-01', { a1: a1.success, numero, a2: a2.success ? 'ACCEPTÉ' : a2.error, credite, total: inv.total, statut: invoiceRow(inv.id).status });
    expect(a1.success).toBe(true);
    expect(String(numero)).toMatch(/^AVR?-\d{3}\/AU\/2026$/);
    expect(a2.success).toBe(false);
    expect(credite).toBeLessThanOrEqual(inv.total);
  });

  it('A-02 avoir sur un article suivi : stock réintégré avec mouvement tracé', async () => {
    const id = await trackedService('Article A02 (fictif)', 10, 5_000);
    const inv = await newInvoice(ACTORS.userA, [{ serviceId: id, description: 'Article A02', quantity: 4, unitPrice: 5_000 }]);
    await actAs(ACTORS.userA);
    const a = await createCreditNote({ invoiceId: inv.id, reason: 'Retour marchandise', items: [{ serviceId: id, description: 'Article A02', quantity: 2, unitPrice: 5_000 }] });
    const mvt = db.prepare(`SELECT type, quantity FROM stock_movements WHERE serviceId = ? ORDER BY rowid DESC LIMIT 1`).get(id);
    recordEvidence(LOT, 'A-02', { a: a.success, stock: stockOf(id), mvt });
    expect(a.success).toBe(true);
    expect(stockOf(id)).toBe(8);
    expect(mvt).toMatchObject({ type: 'CREDIT_NOTE_RESTOCK', quantity: 2 });
  });

  it('A-03 remboursement d’un avoir : statut, écriture OUT au livre, pas de double remboursement', async () => {
    const inv = await newInvoice(ACTORS.userA, item(40_000));
    await actAs(ACTORS.userA);
    await createPayment(pay(inv.id, inv.total));
    const a = await createCreditNote({ invoiceId: inv.id, reason: 'Geste commercial', items: [{ description: 'Geste', quantity: 1, unitPrice: 10_000 }] });
    const aid = a.success ? (a.data as { id: string }).id : '';
    // Mission 09, lot 1 (décision du 2026-11-24) : le remboursement est réservé à l'administrateur.
    const r0 = await refundCreditNoteAction(aid, 'Espèces');
    await actAs(ACTORS.adminA);
    const r1 = await refundCreditNoteAction(aid, 'Espèces');
    const r2 = await refundCreditNoteAction(aid, 'Espèces');
    const livreOut = count(`SELECT COUNT(*) AS c FROM ledger_entries WHERE type = 'OUT' AND deletedAt IS NULL AND (description LIKE '%' || ? || '%' OR reference LIKE '%' || ? || '%')`, aid, aid);
    const statut = (db.prepare('SELECT status FROM credit_notes WHERE id = ?').get(aid) as { status: string }).status;
    recordEvidence(LOT, 'A-03', { a: a.success, parOperateur: r0.success ? 'ACCEPTÉ' : r0.error, r1: r1.success, r2: r2.success ? 'ACCEPTÉ' : r2.error, statut, livreOutTrouve: livreOut });
    expect(r0.success).toBe(false);
    expect(r1.success).toBe(true);
    expect(r2.success).toBe(false);
  });

  it('A-04 aucun avoir sur une facture annulée ; isolation des avoirs', async () => {
    const annulee = await newInvoice(ACTORS.userA, item(15_000));
    await actAs(ACTORS.adminA);
    await deleteInvoice(annulee.id);
    const surAnnulee = await createCreditNote({ invoiceId: annulee.id, reason: 'X', items: [{ description: 'X', quantity: 1, unitPrice: 1_000 }] });
    const inv = await newInvoice(ACTORS.userA, item(15_000));
    await actAs(ACTORS.adminB);
    const autreOrga = await createCreditNote({ invoiceId: inv.id, reason: 'Piraté', items: [{ description: 'X', quantity: 1, unitPrice: 1_000 }] });
    recordEvidence(LOT, 'A-04', { surAnnulee: surAnnulee.success ? 'ACCEPTÉ' : surAnnulee.error, autreOrga: autreOrga.success ? 'ACCEPTÉ' : autreOrga.error });
    expect(surAnnulee.success).toBe(false);
    expect(autreOrga.success).toBe(false);
  });

  it('A-05 constat : suppression d’un avoir (action sans écran)', async () => {
    const id = await trackedService('Article A05 (fictif)', 10, 5_000);
    const inv = await newInvoice(ACTORS.userA, [{ serviceId: id, description: 'Article A05', quantity: 2, unitPrice: 5_000 }]);
    await actAs(ACTORS.userA);
    const a = await createCreditNote({ invoiceId: inv.id, reason: 'Retour', items: [{ serviceId: id, description: 'Article A05', quantity: 2, unitPrice: 5_000 }] });
    const aid = a.success ? (a.data as { id: string }).id : '';
    const stockApresAvoir = stockOf(id);
    const parUser = await deleteCreditNote(aid);
    await actAs(ACTORS.adminA);
    const parAdmin = await deleteCreditNote(aid);
    recordEvidence(LOT, 'A-05', { parUser: parUser.success, parAdmin: parAdmin.success, stockApresAvoir, stockApresSuppression: stockOf(id), statutFacture: invoiceRow(inv.id).status });
    expect(parUser.success).toBe(false);
  });
});
