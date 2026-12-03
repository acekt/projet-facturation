/**
 * Mission 08 — correctifs des anomalies prioritaires (ADR-0090).
 * Lot A (stock) : M08-002, M08-003, M08-004, M08-005, M08-006, M08-009, M08-010.
 * Lot B (annulation) : M08-012, M08-013, M08-014, M08-015, suppression d'un brouillon.
 * Base SQLite en mémoire (tests/setup.ts) ; session simulée.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { createService, updateService, deleteService } from '@/app/actions/service.actions';
import { recordStockMovement, getStockMovements } from '@/app/actions/stock.actions';
import { createLedgerEntryAction, deleteLedgerEntryAction, getLedgerEntriesAction } from '@/app/actions/ledger.actions';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice, deleteInvoice, getInvoices, getInvoiceById } from '@/app/actions/invoice.actions';
import { createCreditNote } from '@/app/actions/credit-note.actions';
import { createPayment } from '@/app/actions/payment.actions';
import { StockRepository } from '@/lib/repositories/StockRepository';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m08-p1';
const ADMIN = { userId: 'admin-m08', name: 'Admin M08', role: 'admin', tenantId: TENANT };
const USER = { userId: 'user-m08', name: 'Opérateur M08', role: 'user', tenantId: TENANT };
type Session = typeof ADMIN;
const actAs = (s: Session) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);

const stockOf = (id: string) => (db.prepare('SELECT stockQuantity AS q FROM services WHERE id = ?').get(id) as { q: number }).q;
const movements = (id: string) => db.prepare('SELECT type, quantity, previousStock, newStock, notes, referenceDoc FROM stock_movements WHERE serviceId = ? ORDER BY rowid').all(id) as Array<{ type: string; quantity: number; previousStock: number; newStock: number; notes: string | null; referenceDoc: string | null }>;
const auditCount = () => (db.prepare('SELECT COUNT(*) AS c FROM audit_logs').get() as { c: number }).c;
const creditTotal = (invoiceId: string) => (db.prepare("SELECT COALESCE(SUM(total), 0) AS s FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')").get(invoiceId) as { s: number }).s;
const invoiceRow = (id: string) => db.prepare('SELECT number, status, total, deletedAt FROM invoices WHERE id = ?').get(id) as { number: string; status: string; total: number; deletedAt: string | null };

let clientId = '';
async function article(name: string, stock: number): Promise<string> {
  await actAs(ADMIN);
  const r = await createService({ name, category: 'Marchandises', unitPrice: 10000, trackStock: 1, stockQuantity: stock, minStockAlert: 1 } as Parameters<typeof createService>[0]);
  expect(r.success, String((r as { error?: string }).error)).toBe(true);
  return (r as { data: { id: string } }).data.id;
}
async function invoice(lines: Array<{ serviceId?: string; description: string; quantity: number; unitPrice: number }>, extra: Record<string, unknown> = {}) {
  await actAs(ADMIN);
  const r = await createInvoice({ clientId, clientName: 'Client M08 (fictif)', date: '2026-11-20', discount: 0, items: lines, ...extra } as Parameters<typeof createInvoice>[0]);
  expect(r.success, String((r as { error?: string }).error)).toBe(true);
  return (r as { data: { id: string; number: string; total: number } }).data;
}

beforeEach(async () => {
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'services', 'clients', 'audit_logs']) {
    db.prepare(`DELETE FROM ${t}`).run();
  }
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-m08', 'admin_m08', 'hash', 'Admin M08', 'admin@m08.test', 'admin', 1, '${TENANT}'),
    ('user-m08', 'user_m08', 'hash', 'Opérateur M08', 'user@m08.test', 'user', 1, '${TENANT}')`).run();
  await actAs(ADMIN);
  const c = await createClient({ name: 'Client M08 (fictif)', phone: '+241 000 00 00' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});

describe('Lot A — stock', () => {
  it('M08-002 : un opérateur ne peut pas saisir de mouvement documentaire (déduction facture, réintégration avoir)', async () => {
    const id = await article('Extincteur A1 (fictif)', 15);
    await actAs(USER);
    const essais = await Promise.all([
      recordStockMovement({ serviceId: id, type: 'INVOICE_DEDUCTION', quantity: 2, referenceDoc: 'FAC-INEXISTANTE' } as never),
      recordStockMovement({ serviceId: id, type: 'CREDIT_NOTE_RESTOCK', quantity: 50, referenceDoc: 'AVR-INEXISTANT' } as never),
    ]);
    expect(essais.every((r) => !r.success)).toBe(true);
    expect(stockOf(id)).toBe(15);
  });

  it('amendement 1 : un opérateur gère les entrées et sorties manuelles, et l\'auteur est identifiable', async () => {
    const id = await article('Extincteur A1b (fictif)', 15);
    await actAs(USER);
    const avant = auditCount();
    const entree = await recordStockMovement({ serviceId: id, type: 'INVENTORY_IN', quantity: 5, notes: 'Livraison fournisseur' });
    const sortie = await recordStockMovement({ serviceId: id, type: 'INVENTORY_OUT', quantity: 2, notes: 'Casse' });
    expect(entree.success && sortie.success).toBe(true);
    expect(stockOf(id)).toBe(18);
    const rows = db.prepare("SELECT created_by FROM stock_movements WHERE serviceId = ? AND type IN ('INVENTORY_IN','INVENTORY_OUT') AND notes IN ('Livraison fournisseur','Casse')").all(id) as Array<{ created_by: string }>;
    expect(rows.map((r) => r.created_by)).toEqual(['user-m08', 'user-m08']);
    expect(auditCount()).toBe(avant + 2);
    const logs = db.prepare("SELECT userId, userName FROM audit_logs ORDER BY rowid DESC LIMIT 2").all() as Array<{ userId: string; userName: string }>;
    expect(logs.every((l) => l.userId === 'user-m08' && l.userName === 'Opérateur M08')).toBe(true);
    const hist = await getStockMovements(id);
    expect((hist.data as Array<{ createdByName: string; notes: string }>).find((m) => m.notes === 'Casse')?.createdByName).toBe('Opérateur M08');
  });

  it('M08-002 : même un administrateur ne peut pas saisir un mouvement documentaire par l\'action serveur', async () => {
    const id = await article('Extincteur A2 (fictif)', 15);
    await actAs(ADMIN);
    const r = await recordStockMovement({ serviceId: id, type: 'CREDIT_NOTE_RESTOCK', quantity: 50 } as never);
    expect(r.success).toBe(false);
    expect(stockOf(id)).toBe(15);
  });

  it('M08-006 : un mouvement manuel est tracé au journal d\'audit', async () => {
    const id = await article('Extincteur A3 (fictif)', 10);
    await actAs(ADMIN);
    const avant = auditCount();
    const r = await recordStockMovement({ serviceId: id, type: 'INVENTORY_OUT', quantity: 3, notes: 'Casse' });
    expect(r.success).toBe(true);
    expect(stockOf(id)).toBe(7);
    expect(auditCount()).toBe(avant + 1);
    const log = db.prepare("SELECT details, userId FROM audit_logs ORDER BY rowid DESC LIMIT 1").get() as { details: string; userId: string };
    expect(log.details).toMatch(/Sortie de stock manuelle : 3/);
    expect(log.userId).toBe('admin-m08');
  });

  it('M08-009 et M08-010 : type inconnu refusé ; mouvement manuel sur article supprimé refusé, documentaire accepté', async () => {
    const id = await article('Extincteur A4 (fictif)', 10);
    expect(() => StockRepository.recordStockMovement({ serviceId: id, type: 'TYPE_INCONNU' as never, quantity: 1 }, 'admin-m08', TENANT)).toThrow(/inconnu/);
    await actAs(ADMIN);
    await deleteService(id);
    expect(() => StockRepository.recordStockMovement({ serviceId: id, type: 'INVENTORY_IN', quantity: 1 }, 'admin-m08', TENANT)).toThrow(/supprimé/);
    expect(() => StockRepository.recordStockMovement({ serviceId: id, type: 'CREDIT_NOTE_RESTOCK', quantity: 1, referenceDoc: 'AVR-TEST' }, 'admin-m08', TENANT)).not.toThrow();
    expect(stockOf(id)).toBe(11);
  });

  it('M08-004 : le stock initial apparaît dans l\'historique', async () => {
    const id = await article('Extincteur A5 (fictif)', 10);
    expect(stockOf(id)).toBe(10);
    expect(movements(id)).toEqual([expect.objectContaining({ type: 'INVENTORY_IN', quantity: 10, previousStock: 0, newStock: 10, notes: 'Stock initial' })]);
  });

  it('M08-003 : modifier la quantité dans la fiche article crée un mouvement d\'ajustement tracé', async () => {
    const id = await article('Extincteur A6 (fictif)', 10);
    await actAs(ADMIN);
    const base = { name: 'Extincteur A6 (fictif)', category: 'Marchandises', unitPrice: 10000, trackStock: 1, minStockAlert: 1 };
    expect((await updateService(id, { ...base, stockQuantity: 50 } as never)).success).toBe(true);
    expect((await updateService(id, { ...base, stockQuantity: 45 } as never)).success).toBe(true);
    expect((await updateService(id, { ...base, stockQuantity: 45, unitPrice: 12000 } as never)).success).toBe(true);
    expect(stockOf(id)).toBe(45);
    const mv = movements(id);
    expect(mv).toHaveLength(3); // stock initial + 2 ajustements, aucun pour la modification sans changement de quantité
    expect(mv[1]).toMatchObject({ type: 'INVENTORY_IN', quantity: 40, previousStock: 10, newStock: 50, notes: 'Ajustement depuis la fiche article' });
    expect(mv[2]).toMatchObject({ type: 'INVENTORY_OUT', quantity: 5, previousStock: 50, newStock: 45 });
    const log = db.prepare("SELECT details FROM audit_logs WHERE entityId = ? AND details LIKE '%ajusté%' ORDER BY rowid DESC LIMIT 1").get(id) as { details: string };
    expect(log.details).toMatch(/50 → 45/);
  });

  it('M08-005 : un stock ou un seuil négatif est refusé', async () => {
    await actAs(ADMIN);
    const r = await createService({ name: 'Article négatif (fictif)', category: 'Marchandises', unitPrice: 1000, trackStock: 1, stockQuantity: -5, minStockAlert: -2 } as never);
    expect(r.success).toBe(false);
  });
});

describe('Amendement 1 — livre des comptes géré par l\'opérateur, avec traçabilité', () => {
  const ecriture = (description: string) => ({ date: '2026-11-20', type: 'OUT' as const, category: 'Fournitures', description, amount: 15000, paymentMethod: 'Espèces' });
  const ADMIN2 = { ...ADMIN };
  const USER2 = { userId: 'user2-m08', name: 'Opératrice Deux', role: 'user', tenantId: TENANT };

  beforeEach(() => {
    db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('user2-m08', 'user2_m08', 'hash', 'Opératrice Deux', 'user2@m08.test', 'user', 1, '${TENANT}')`).run();
  });

  it('l\'opérateur saisit une écriture : son nom apparaît dans la liste et au journal d\'audit', async () => {
    await actAs(USER);
    const r = await createLedgerEntryAction(ecriture('Achat de cartouches (fictif)'));
    expect(r.success, String(r.error)).toBe(true);
    const liste = await getLedgerEntriesAction({});
    const e = (liste.data || []).find((x) => x.id === r.data!.id);
    expect(e?.created_by).toBe('user-m08');
    expect(e?.createdByName).toBe('Opérateur M08');
    const log = db.prepare("SELECT userId FROM audit_logs WHERE entityId = ?").get(r.data!.id) as { userId: string };
    expect(log.userId).toBe('user-m08');
  });

  it('l\'opérateur supprime ses propres écritures, pas celles d\'un collègue ; la suppression est tracée', async () => {
    await actAs(USER);
    const mienne = (await createLedgerEntryAction(ecriture('Écriture de l\'opérateur (fictive)'))).data!;
    await actAs(USER2 as Session);
    const autre = (await createLedgerEntryAction(ecriture('Écriture d\'une collègue (fictive)'))).data!;

    await actAs(USER);
    const refus = await deleteLedgerEntryAction(autre.id);
    expect(refus.success).toBe(false);
    expect(refus.error).toMatch(/que vous avez saisies/);
    const ok = await deleteLedgerEntryAction(mienne.id);
    expect(ok.success, String(ok.error)).toBe(true);

    const deleted = db.prepare('SELECT deletedAt FROM ledger_entries WHERE id = ?').get(mienne.id) as { deletedAt: string | null };
    expect(deleted.deletedAt).not.toBeNull();
    const log = db.prepare("SELECT userId, details FROM audit_logs WHERE entityId = ? AND action = 'DELETE'").get(mienne.id) as { userId: string; details: string };
    expect(log.userId).toBe('user-m08');
    expect(log.details).toMatch(/15 000 FCFA/);

    await actAs(ADMIN2);
    expect((await deleteLedgerEntryAction(autre.id)).success).toBe(true);
  });

  it('une écriture liée à un paiement ne se supprime jamais à la main, même par l\'administrateur', async () => {
    const inv = await invoice([{ description: 'Prestation (fictive)', quantity: 1, unitPrice: 40000 }]);
    await actAs(ADMIN);
    expect((await createPayment({ invoiceId: inv.id, amount: 10000, paymentMethod: 'Espèces', date: '2026-11-20' })).success).toBe(true);
    const lie = db.prepare('SELECT id FROM ledger_entries WHERE linkedPaymentId IS NOT NULL OR linkedInvoiceId IS NOT NULL LIMIT 1').get() as { id: string } | undefined;
    expect(lie).toBeDefined();
    const r = await deleteLedgerEntryAction(lie!.id);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/liée à une facture ou à un paiement/);
  });
});

describe('Lot B — annulation d\'une facture', () => {
  it('M08-012 et M08-013 : l\'annulation réintègre le stock et la facture reste visible, « annulée »', async () => {
    const id = await article('Extincteur B1 (fictif)', 10);
    const inv = await invoice([{ serviceId: id, description: 'Extincteur B1 (fictif)', quantity: 4, unitPrice: 10000 }]);
    expect(stockOf(id)).toBe(6);

    const r = await deleteInvoice(inv.id);
    expect(r.success, String(r.error)).toBe(true);
    expect(stockOf(id)).toBe(10);
    expect(movements(id).at(-1)).toMatchObject({ type: 'CREDIT_NOTE_RESTOCK', quantity: 4 });

    const row = invoiceRow(inv.id);
    expect(row.status).toBe('CANCELLED'); // mission 09, lot 2 : écriture canonique
    expect(row.deletedAt).toBeNull();
    expect(creditTotal(inv.id)).toBe(row.total);
    const liste = await getInvoices();
    expect((liste.data || []).map((i: { id: string }) => i.id)).toContain(inv.id);
    expect((await getInvoiceById(inv.id)).success).toBe(true);
  });

  it('une facture avec remise s\'annule pour son montant exact', async () => {
    const id = await article('Extincteur B2 (fictif)', 10);
    const inv = await invoice([{ serviceId: id, description: 'Extincteur B2 (fictif)', quantity: 3, unitPrice: 10000 }], { discount: 5000 });
    const r = await deleteInvoice(inv.id);
    expect(r.success, String(r.error)).toBe(true);
    expect(creditTotal(inv.id)).toBe(invoiceRow(inv.id).total);
    expect(stockOf(id)).toBe(10);
  });

  it('M08-014 : après un avoir partiel, l\'annulation crédite le solde et réintègre le reste du stock', async () => {
    const id = await article('Extincteur B3 (fictif)', 10);
    const inv = await invoice([
      { serviceId: id, description: 'Extincteur B3 (fictif)', quantity: 4, unitPrice: 10000 },
      { description: 'Main-d\'œuvre (fictive)', quantity: 1, unitPrice: 25000 },
    ]);
    expect(stockOf(id)).toBe(6);
    await actAs(ADMIN);
    const partiel = await createCreditNote({ invoiceId: inv.id, reason: 'Retour partiel', items: [{ serviceId: id, description: 'Extincteur B3 (fictif)', quantity: 1, unitPrice: 10000 }] } as never);
    expect(partiel.success, String((partiel as { error?: string }).error)).toBe(true);
    expect(stockOf(id)).toBe(7);

    const r = await deleteInvoice(inv.id);
    expect(r.success, String(r.error)).toBe(true);
    expect(creditTotal(inv.id)).toBe(invoiceRow(inv.id).total);
    expect(stockOf(id)).toBe(10);
    expect(invoiceRow(inv.id).status).toBe('CANCELLED'); // mission 09, lot 2 : écriture canonique
  });

  it('garde-fous : double annulation, encaissement d\'une facture annulée ou d\'un brouillon, annulation d\'une facture payée', async () => {
    const inv = await invoice([{ description: 'Prestation (fictive)', quantity: 1, unitPrice: 50000 }]);
    expect((await deleteInvoice(inv.id)).success).toBe(true);
    const encore = await deleteInvoice(inv.id);
    expect(encore.success).toBe(false);
    expect(encore.error).toMatch(/déjà annulée/);

    const pay = await createPayment({ invoiceId: inv.id, amount: 1000, paymentMethod: 'Espèces', date: '2026-11-20' });
    expect(pay.success).toBe(false);
    expect(pay.error).toMatch(/annulée/);

    const brouillon = await invoice([{ description: 'Prestation brouillon (fictive)', quantity: 1, unitPrice: 30000 }], { status: 'draft' });
    const payB = await createPayment({ invoiceId: brouillon.id, amount: 1000, paymentMethod: 'Espèces', date: '2026-11-20' });
    expect(payB.success).toBe(false);
    expect(payB.error).toMatch(/brouillon/);

    const payee = await invoice([{ description: 'Prestation payée (fictive)', quantity: 1, unitPrice: 20000 }]);
    expect((await createPayment({ invoiceId: payee.id, amount: 5000, paymentMethod: 'Espèces', date: '2026-11-20' })).success).toBe(true);
    const annul = await deleteInvoice(payee.id);
    expect(annul.success).toBe(false);
    expect(invoiceRow(payee.id).status).not.toBe('CANCELLED'); // mission 09, lot 2 : écriture canonique
  });

  it('une prestation du catalogue NON suivie en stock se facture et s\'annule normalement', async () => {
    await actAs(ADMIN);
    const s = await createService({ name: 'Maintenance annuelle (fictive)', category: 'Prestation de services', unitPrice: 75000 } as never);
    expect(s.success).toBe(true);
    const svc = (s as { data: { id: string } }).data.id;
    const inv = await invoice([{ serviceId: svc, description: 'Maintenance annuelle (fictive)', quantity: 1, unitPrice: 75000 }]);
    expect(movements(svc)).toHaveLength(0);
    const r = await deleteInvoice(inv.id);
    expect(r.success, String(r.error)).toBe(true);
    expect(creditTotal(inv.id)).toBe(invoiceRow(inv.id).total);
  });

  it('supprimer un brouillon : suppression logique, sans avoir ni mouvement de stock', async () => {
    const id = await article('Extincteur B5 (fictif)', 10);
    const brouillon = await invoice([{ serviceId: id, description: 'Extincteur B5 (fictif)', quantity: 2, unitPrice: 10000 }], { status: 'draft' });
    expect(stockOf(id)).toBe(10);
    const r = await deleteInvoice(brouillon.id);
    expect(r.success, String(r.error)).toBe(true);
    expect(invoiceRow(brouillon.id).deletedAt).not.toBeNull();
    expect(creditTotal(brouillon.id)).toBe(0);
    expect(stockOf(id)).toBe(10);
  });
});
