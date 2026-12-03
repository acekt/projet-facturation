/**
 * Mission 09, lot 4 — corrections d'erreurs et droits (2026-11-24).
 *  - C5 : annulation d'un paiement erroné (administrateur, motif obligatoire, livre et statut à jour).
 *  - C8 : une seule table de droits (lib/permissions.ts) pour l'écran et le serveur.
 *  - Décisions : tout opérateur encaisse n'importe quelle facture émise ; l'opérateur supprime ses brouillons.
 *  - C9 : les messages du serveur sont affichés, les codes techniques traduits.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { Permissions } from '@/lib/permissions';
import { toUserMessage } from '@/lib/utils/action-error';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice, deleteInvoice } from '@/app/actions/invoice.actions';
import { createPayment, deletePayment } from '@/app/actions/payment.actions';
import { createCreditNote, refundCreditNoteAction } from '@/app/actions/credit-note.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m09-l4';
const ADMIN = { userId: 'admin-l4', name: 'Admin L4', role: 'admin', tenantId: TENANT };
const OP1 = { userId: 'op1-l4', name: 'Opérateur Un', role: 'user', tenantId: TENANT };
const OP2 = { userId: 'op2-l4', name: 'Opérateur Deux', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const invoiceStatus = (id: string) => (db.prepare('SELECT status FROM invoices WHERE id = ?').get(id) as { status: string }).status;

let clientId = '';

async function facture(by: typeof ADMIN, extra: Record<string, unknown> = {}) {
  await actAs(by);
  const r = await createInvoice({ clientId, clientName: 'Client L4 (fictif)', date: '2026-11-24', discount: 0, items: [{ description: 'Prestation', quantity: 1, unitPrice: 100_000 }], ...extra } as Parameters<typeof createInvoice>[0]);
  expect(r.success, String((r as { error?: string }).error)).toBe(true);
  return (r as { data: { id: string; total: number } }).data;
}
async function payer(by: typeof ADMIN, invoiceId: string, amount: number) {
  await actAs(by);
  return createPayment({ invoiceId, amount, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
}

beforeEach(async () => {
  for (const t of ['credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'clients', 'audit_logs']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-l4', 'admin_l4', 'hash', 'Admin L4', 'admin@l4.test', 'admin', 1, '${TENANT}'),
    ('op1-l4', 'op1_l4', 'hash', 'Opérateur Un', 'op1@l4.test', 'user', 1, '${TENANT}'),
    ('op2-l4', 'op2_l4', 'hash', 'Opérateur Deux', 'op2@l4.test', 'user', 1, '${TENANT}')`).run();
  await actAs(ADMIN);
  const c = await createClient({ name: 'Client L4 (fictif)', phone: '+241 000 00 04' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});

describe('Table unique des droits', () => {
  it('reflète les règles décidées', () => {
    expect(Permissions.recordPayment('user')).toBe(true);
    expect(Permissions.cancelPayment('user')).toBe(false);
    expect(Permissions.cancelPayment('admin')).toBe(true);
    expect(Permissions.deleteDraftInvoice('user', true)).toBe(true);
    expect(Permissions.deleteDraftInvoice('user', false)).toBe(false);
    expect(Permissions.cancelIssuedInvoice('user')).toBe(false);
    expect(Permissions.manageCatalog('user')).toBe(false);
    expect(Permissions.refundCreditNote('user')).toBe(false);
  });
});

describe('Encaissement par un autre opérateur (décision du 2026-11-24)', () => {
  it('un opérateur encaisse la facture d\'un collègue ; le paiement est tracé à son nom', async () => {
    const inv = await facture(OP1);
    const r = await payer(OP2, inv.id, 50_000);
    expect(r.success, String((r as { error?: string }).error)).toBe(true);
    const row = db.prepare('SELECT created_by FROM payments WHERE invoiceId = ?').get(inv.id) as { created_by: string };
    expect(row.created_by).toBe('op2-l4');
    const ledger = db.prepare('SELECT created_by FROM ledger_entries WHERE linkedInvoiceId = ?').get(inv.id) as { created_by: string };
    expect(ledger.created_by).toBe('op2-l4');
  });
});

describe('C5 — annulation d\'un paiement erroné', () => {
  it('réservée à l\'administrateur', async () => {
    const inv = await facture(OP1);
    const p = await payer(OP1, inv.id, 50_000);
    await actAs(OP1);
    const r = await deletePayment((p as { data: { id: string } }).data.id, 'Montant saisi par erreur');
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/administrateur/);
  });

  it('motif obligatoire', async () => {
    const inv = await facture(OP1);
    const p = await payer(OP1, inv.id, 50_000);
    await actAs(ADMIN);
    const r = await deletePayment((p as { data: { id: string } }).data.id, '  ');
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/motif/);
  });

  it('annule le paiement et son écriture au livre, recalcule le statut, trace le motif', async () => {
    const inv = await facture(OP1);
    const p = await payer(OP1, inv.id, inv.total);
    expect(invoiceStatus(inv.id)).toBe('PAID');
    await actAs(ADMIN);
    const r = await deletePayment((p as { data: { id: string } }).data.id, 'Paiement enregistré sur la mauvaise facture');
    expect(r.success, r.error).toBe(true);
    expect(invoiceStatus(inv.id)).toBe('UNPAID');
    const pay = db.prepare('SELECT deletedAt FROM payments WHERE invoiceId = ?').get(inv.id) as { deletedAt: string | null };
    expect(pay.deletedAt).not.toBeNull();
    const ledgerActive = (db.prepare('SELECT COUNT(*) AS c FROM ledger_entries WHERE linkedInvoiceId = ? AND deletedAt IS NULL').get(inv.id) as { c: number }).c;
    expect(ledgerActive).toBe(0);
    const audit = db.prepare("SELECT details, userId FROM audit_logs WHERE action = 'DELETE' AND entityType = 'payment' ORDER BY rowid DESC LIMIT 1").get() as { details: string; userId: string };
    expect(audit.details).toMatch(/motif : Paiement enregistré sur la mauvaise facture/);
    expect(audit.userId).toBe('admin-l4');
  });

  it('refusée si le paiement justifiait un remboursement déjà fait', async () => {
    const inv = await facture(OP1);
    const p = await payer(OP1, inv.id, inv.total);
    await actAs(OP1);
    const note = await createCreditNote({ invoiceId: inv.id, reason: 'Geste', items: [{ description: 'Remise', quantity: 1, unitPrice: 10_000 }] } as Parameters<typeof createCreditNote>[0]);
    await actAs(ADMIN);
    expect((await refundCreditNoteAction((note as { data: { id: string } }).data.id)).success).toBe(true);
    const r = await deletePayment((p as { data: { id: string } }).data.id, 'Erreur de saisie');
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/déjà été remboursé/);
  });
});

describe('C8 — suppression et annulation de facture', () => {
  it('l\'opérateur supprime son propre brouillon', async () => {
    const inv = await facture(OP1, { status: 'DRAFT' });
    await actAs(OP1);
    const r = await deleteInvoice(inv.id);
    expect(r.success, r.error).toBe(true);
  });

  it('l\'opérateur ne supprime pas le brouillon d\'un collègue', async () => {
    const inv = await facture(OP1, { status: 'DRAFT' });
    await actAs(OP2);
    const r = await deleteInvoice(inv.id);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/autre utilisateur/);
  });

  it('l\'opérateur n\'annule pas une facture émise ; l\'administrateur le peut', async () => {
    const inv = await facture(OP1);
    await actAs(OP1);
    const r1 = await deleteInvoice(inv.id);
    expect(r1.success).toBe(false);
    expect(r1.error).toMatch(/administrateur/);
    await actAs(ADMIN);
    const r2 = await deleteInvoice(inv.id);
    expect(r2.success, r2.error).toBe(true);
  });
});

describe('C9 — messages affichés à l\'utilisateur', () => {
  it('affiche tel quel un message rédigé pour l\'utilisateur', () => {
    expect(toUserMessage('Cette facture a déjà reçu des paiements.', 'Erreur')).toBe('Cette facture a déjà reçu des paiements.');
  });
  it('traduit les codes techniques hérités', () => {
    expect(toUserMessage('Forbidden: You can only update your own quotes', 'Erreur')).toMatch(/Action refusée/);
    expect(toUserMessage('Unauthorized', 'Erreur')).toMatch(/reconnectez-vous/);
    expect(toUserMessage('Invoice not found', 'Erreur')).toMatch(/introuvable/);
    expect(toUserMessage('Failed to record payment', 'Échec de l\'enregistrement.')).toBe('Échec de l\'enregistrement.');
    expect(toUserMessage(undefined, 'Repli')).toBe('Repli');
  });
});
