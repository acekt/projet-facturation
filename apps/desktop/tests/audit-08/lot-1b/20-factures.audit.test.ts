/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : Factures (W23 à W26, W33).
 * Attendus : numérotation FAC-NNN/AU/AAAA ; facture émise immuable (ADR-0033, 0065) ; jamais supprimée physiquement
 * ni renumérotée (ADR-0089) ; déduction de stock à la facturation et réintégration par avoir (W33) ;
 * client inactif non facturable (InvoiceService) ; annulation réservée à l'admin (ADR-0029) ; isolation.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { createInvoice, updateInvoice, deleteInvoice, getInvoiceById, getInvoices } from '@/app/actions/invoice.actions';
import { createCreditNote } from '@/app/actions/credit-note.actions';
import { updateClient } from '@/app/actions/client.actions';
import { ACTORS, actAs, count, recordEvidence, seedBaseline } from '../harness/fixtures';
import { CLIENT_A1, CLIENT_B1, invoiceInput, invoiceRow, newInvoice, stockOf, trackedService } from './_helpers';

const LOT = 'lot-1b-factures';

describe('Lot 1B — Factures', () => {
  let article = '';

  beforeAll(async () => {
    await seedBaseline();
    article = await trackedService('Article F (fictif)', 10, 10_000);
  });

  it('F-01 création par un user avec un article suivi : numéro, statut, stock déduit avec mouvement tracé', async () => {
    const inv = await newInvoice(ACTORS.userA, [{ serviceId: article, description: 'Article F', quantity: 3, unitPrice: 10_000 }]);
    const mvt = db.prepare(`SELECT type, quantity, previousStock, newStock FROM stock_movements WHERE serviceId = ? ORDER BY rowid DESC LIMIT 1`).get(article);
    recordEvidence(LOT, 'F-01', { inv, stock: stockOf(article), mvt });
    expect(inv.number).toMatch(/^FAC-\d{3}\/AU\/2026$/);
    expect(inv.status).toBe('UNPAID');
    expect(Number.isInteger(inv.total)).toBe(true);
    expect(stockOf(article)).toBe(7);
    expect(mvt).toMatchObject({ type: 'INVOICE_DEDUCTION', quantity: 3, previousStock: 10, newStock: 7 });
  });

  it('F-02 stock insuffisant : refus, aucune facture, stock intact', async () => {
    await actAs(ACTORS.userA);
    const avant = { factures: count('SELECT COUNT(*) AS c FROM invoices'), stock: stockOf(article) };
    const r = await createInvoice(invoiceInput([{ serviceId: article, description: 'Article F', quantity: 999, unitPrice: 10_000 }]));
    recordEvidence(LOT, 'F-02', { r: r.success ? 'ACCEPTÉ' : r.error, avant, apres: { factures: count('SELECT COUNT(*) AS c FROM invoices'), stock: stockOf(article) } });
    expect(r.success).toBe(false);
    expect(count('SELECT COUNT(*) AS c FROM invoices')).toBe(avant.factures);
    expect(stockOf(article)).toBe(avant.stock);
  });

  it('F-03 client inactif, client d’une autre organisation : facturation refusée', async () => {
    await actAs(ACTORS.adminA);
    await updateClient('audit08-client-a1', { name: 'Client A1 (fictif)', phone: '+241 00 00 00 01', status: 'inactive' });
    const inactif = await createInvoice(invoiceInput([{ description: 'Prestation', quantity: 1, unitPrice: 1000 }]));
    await updateClient('audit08-client-a1', { name: 'Client A1 (fictif)', phone: '+241 00 00 00 01', status: 'active' });
    const autreOrga = await createInvoice(invoiceInput([{ description: 'Prestation', quantity: 1, unitPrice: 1000 }], { ...CLIENT_B1 }));
    recordEvidence(LOT, 'F-03', { inactif: inactif.success ? 'ACCEPTÉ' : inactif.error, autreOrga: autreOrga.success ? 'ACCEPTÉ' : autreOrga.error });
    expect(inactif.success).toBe(false);
    expect(autreOrga.success).toBe(false);
  });

  it('F-04 facture émise immuable ; brouillon modifiable', async () => {
    const emise = await newInvoice(ACTORS.userA, [{ description: 'Prestation', quantity: 1, unitPrice: 20_000 }]);
    const modifEmise = await updateInvoice(emise.id, invoiceInput([{ description: 'Modifiée', quantity: 1, unitPrice: 1 }]));
    const brouillon = await newInvoice(ACTORS.userA, [{ description: 'Brouillon', quantity: 1, unitPrice: 5_000 }], { status: 'draft' });
    const modifBrouillon = await updateInvoice(brouillon.id, invoiceInput([{ description: 'Brouillon modifié', quantity: 2, unitPrice: 5_000 }], { status: 'draft' }));
    recordEvidence(LOT, 'F-04', { emise: invoiceRow(emise.id), modifEmise, brouillon: brouillon.number, modifBrouillon: modifBrouillon.success });
    expect(modifEmise.success).toBe(false);
    expect(invoiceRow(emise.id).total).toBe(emise.total);
    expect(modifBrouillon.success).toBe(true);
  });

  it('F-05 constat : double soumission simultanée de la même facture', async () => {
    await actAs(ACTORS.userA);
    const avant = count('SELECT COUNT(*) AS c FROM invoices');
    const res = await Promise.all([1, 2].map(() => createInvoice(invoiceInput([{ description: 'Double clic', quantity: 1, unitPrice: 7_000 }]))));
    recordEvidence(LOT, 'F-05', { res: res.map((r) => r.success), creees: count('SELECT COUNT(*) AS c FROM invoices') - avant });
    expect(res.every((r) => typeof r.success === 'boolean')).toBe(true);
  });

  it('F-06 annulation par un user : refusée (ADR-0029)', async () => {
    const inv = await newInvoice(ACTORS.userA, [{ description: 'Prestation', quantity: 1, unitPrice: 9_000 }]);
    await actAs(ACTORS.userA);
    const r = await deleteInvoice(inv.id);
    recordEvidence(LOT, 'F-06', { r, row: invoiceRow(inv.id) });
    expect(r.success).toBe(false);
    expect(invoiceRow(inv.id).deletedAt).toBeNull();
  });

  it('F-07 annulation par un admin : numéro conservé, avoir du montant total, ligne conservée, trace', async () => {
    const inv = await newInvoice(ACTORS.userA, [{ description: 'Prestation', quantity: 2, unitPrice: 15_000 }]);
    await actAs(ACTORS.adminA);
    const r = await deleteInvoice(inv.id);
    const row = invoiceRow(inv.id);
    const avoirs = db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL').get(inv.id) as { n: number; total: number };
    const audit = count(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ? AND action = 'DELETE'`, inv.id);
    const liste = await getInvoices();
    const visible = liste.success && (liste.data as Array<{ id: string }>).some((x) => x.id === inv.id);
    recordEvidence(LOT, 'F-07', { r: r.success, row, avoirs, audit, visibleDansGetInvoices: visible });
    expect(r.success).toBe(true);
    expect(row.number).toBe(inv.number);
    expect(row.status).toBe('CANCELLED'); // mission 09, lot 2 : écriture canonique
    expect(avoirs).toEqual({ n: 1, total: inv.total });
    expect(audit).toBe(1);
  });

  it('F-08 annulation d’une facture d’article suivi : le stock déduit est réintégré', async () => {
    const id = await trackedService('Article F08 (fictif)', 10, 10_000);
    const inv = await newInvoice(ACTORS.userA, [{ serviceId: id, description: 'Article F08', quantity: 4, unitPrice: 10_000 }]);
    const apresFacture = stockOf(id);
    await actAs(ACTORS.adminA);
    const r = await deleteInvoice(inv.id);
    recordEvidence(LOT, 'F-08', { r: r.success, stockInitial: 10, apresFacture, apresAnnulation: stockOf(id) });
    expect(apresFacture).toBe(6);
    expect(stockOf(id)).toBe(10);
  });

  it('F-09 annulation après un avoir partiel : la facture est entièrement neutralisée', async () => {
    const inv = await newInvoice(ACTORS.userA, [{ description: 'Prestation', quantity: 10, unitPrice: 10_000 }]);
    await actAs(ACTORS.adminA);
    const partiel = await createCreditNote({ invoiceId: inv.id, reason: 'Remise commerciale', items: [{ description: 'Partiel', quantity: 1, unitPrice: 10_000 }] });
    const r = await deleteInvoice(inv.id);
    const credite = (db.prepare('SELECT COALESCE(SUM(total),0) AS t FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL').get(inv.id) as { t: number }).t;
    recordEvidence(LOT, 'F-09', { partiel: partiel.success, annulation: r.success, totalFacture: inv.total, totalCredite: credite, row: invoiceRow(inv.id) });
    expect(r.success).toBe(true);
    expect(credite).toBe(inv.total);
  });

  it('F-10 isolation : l’organisation B ne lit ni n’annule une facture de A', async () => {
    const inv = await newInvoice(ACTORS.userA, [{ description: 'Prestation', quantity: 1, unitPrice: 11_000 }]);
    await actAs(ACTORS.adminB);
    const lu = await getInvoiceById(inv.id);
    const annule = await deleteInvoice(inv.id);
    const listeB = await getInvoices();
    const fuite = listeB.success && (listeB.data as Array<{ id: string }>).some((x) => x.id === inv.id);
    recordEvidence(LOT, 'F-10', { lu: lu.success, annule, fuite, row: invoiceRow(inv.id) });
    expect(lu.success).toBe(false);
    expect(annule.success).toBe(false);
    expect(fuite).toBe(false);
    expect(invoiceRow(inv.id).deletedAt).toBeNull();
  });
});
