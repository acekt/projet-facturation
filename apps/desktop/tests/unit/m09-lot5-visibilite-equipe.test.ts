/**
 * Mission 09, lot 5 — ce que voit l'opérateur (décision du 2026-11-24 : « tout voir, agir sur les siens »).
 *  - L'équipe voit tous les devis, factures, avoirs et paiements de l'organisation.
 *  - Les actions restent réservées à l'auteur (ou à l'administrateur) ; le tableau de bord reste personnel.
 *  - Brouillons de devis enregistrés sur le serveur ; rien qui identifie un document n'est gardé sur le poste.
 *  - Notifications « lues » propres à chaque utilisateur.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice, getInvoices, getInvoiceById, deleteInvoice } from '@/app/actions/invoice.actions';
import { createQuote, getQuotes, getQuoteById, updateQuote, updateQuoteStatus, convertQuoteToInvoice } from '@/app/actions/quote.actions';
import { createPayment, getPayments } from '@/app/actions/payment.actions';
import { createCreditNote, getCreditNotes } from '@/app/actions/credit-note.actions';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { useStore } from '@/lib/store';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m09-l5';
const ADMIN = { userId: 'admin-l5', name: 'Admin L5', role: 'admin', tenantId: TENANT };
const OP1 = { userId: 'op1-l5', name: 'Opérateur Un', role: 'user', tenantId: TENANT };
const OP2 = { userId: 'op2-l5', name: 'Opérateur Deux', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
let clientId = '';
const line = [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }];

async function facture(by: typeof ADMIN, status?: string) {
  await actAs(by);
  const r = await createInvoice({ clientId, clientName: 'Client L5 (fictif)', date: '2026-11-24', discount: 0, items: line, ...(status ? { status } : {}) } as Parameters<typeof createInvoice>[0]);
  return (r as { data: { id: string; total: number } }).data;
}
async function devis(by: typeof ADMIN, status?: 'draft') {
  await actAs(by);
  const r = await createQuote({ clientId, clientName: 'Client L5 (fictif)', date: '2026-11-24', validUntil: '2026-12-31', discount: 0, items: line, ...(status ? { status } : {}) } as Parameters<typeof createQuote>[0]);
  expect(r.success, (r as { error?: string }).error).toBe(true);
  return (r as { data: { id: string } }).data;
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00'));
  for (const t of ['credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'audit_logs', 'sequences']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-l5', 'admin_l5', 'hash', 'Admin L5', 'admin@l5.test', 'admin', 1, '${TENANT}'),
    ('op1-l5', 'op1_l5', 'hash', 'Opérateur Un', 'op1@l5.test', 'user', 1, '${TENANT}'),
    ('op2-l5', 'op2_l5', 'hash', 'Opérateur Deux', 'op2@l5.test', 'user', 1, '${TENANT}')`).run();
  await actAs(ADMIN);
  const c = await createClient({ name: 'Client L5 (fictif)', phone: '+241 000 00 05' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
  vi.useRealTimers();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00'));
});

describe('L\'équipe voit tous les documents de l\'organisation', () => {
  it('listes et consultation : factures, devis, paiements et avoirs d\'un collègue', async () => {
    const inv = await facture(OP1);
    const q = await devis(OP1);
    await actAs(OP1);
    await createPayment({ invoiceId: inv.id, amount: 1_000, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    await createCreditNote({ invoiceId: inv.id, reason: 'Geste', items: [{ description: 'Remise', quantity: 1, unitPrice: 1_000 }] } as Parameters<typeof createCreditNote>[0]);

    await actAs(OP2);
    expect(((await getInvoices()).data as Array<{ id: string }>).some((i) => i.id === inv.id)).toBe(true);
    expect(((await getQuotes()).data as Array<{ id: string }>).some((x) => x.id === q.id)).toBe(true);
    expect(((await getPayments()).data as Array<{ invoiceId: string }>).some((p) => p.invoiceId === inv.id)).toBe(true);
    expect(((await getCreditNotes()).data as Array<{ invoiceId: string }>).some((n) => n.invoiceId === inv.id)).toBe(true);
    expect((await getInvoiceById(inv.id)).success).toBe(true);
    expect((await getQuoteById(q.id)).success).toBe(true);
  });
});

describe('… mais n\'agit que sur les siens', () => {
  it('un opérateur ne modifie, ne marque ni ne convertit le devis d\'un collègue', async () => {
    const q = await devis(OP1);
    await actAs(OP2);
    const upd = await updateQuote(q.id, { clientId, clientName: 'Client L5 (fictif)', date: '2026-11-24', validUntil: '2026-12-31', discount: 0, items: line } as Parameters<typeof updateQuote>[1]);
    expect(upd.success).toBe(false);
    expect((await updateQuoteStatus(q.id, 'ENVOYE')).success).toBe(false);
    expect((await convertQuoteToInvoice(q.id)).success).toBe(false);
  });

  it('un opérateur n\'émet pas d\'avoir sur la facture d\'un collègue, mais peut l\'encaisser', async () => {
    const inv = await facture(OP1);
    await actAs(OP2);
    const avoir = await createCreditNote({ invoiceId: inv.id, reason: 'X', items: [{ description: 'Remise', quantity: 1, unitPrice: 1_000 }] } as Parameters<typeof createCreditNote>[0]);
    expect(avoir.success).toBe(false);
    expect(avoir.error).toMatch(/auteur de la facture/);
    const paiement = await createPayment({ invoiceId: inv.id, amount: 1_000, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    expect(paiement.success).toBe(true);
  });

  it('un opérateur ne supprime pas le brouillon d\'un collègue', async () => {
    const brouillon = await facture(OP1, 'DRAFT');
    await actAs(OP2);
    expect((await deleteInvoice(brouillon.id)).success).toBe(false);
  });

  it('le tableau de bord de l\'opérateur reste centré sur ses propres chiffres', async () => {
    const inv1 = await facture(OP1);
    const inv2 = await facture(OP2);
    await actAs(OP1);
    await createPayment({ invoiceId: inv1.id, amount: 5_000, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    await actAs(OP2);
    await createPayment({ invoiceId: inv2.id, amount: 7_000, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    expect(MetricsRepository.getTotalRevenue('op1-l5', 'user', '1=1', TENANT)).toBe(5_000);
    expect(MetricsRepository.getTotalRevenue('admin-l5', 'admin', '1=1', TENANT)).toBe(12_000);
  });
});

describe('Brouillons de devis sur le serveur', () => {
  it('un brouillon n\'est ni envoyable ni convertible ; une fois généré, il devient « En attente »', async () => {
    const q = await devis(OP1, 'draft');
    expect((db.prepare('SELECT status FROM quotes WHERE id = ?').get(q.id) as { status: string }).status).toBe('draft');
    await actAs(OP1);
    expect((await updateQuoteStatus(q.id, 'ENVOYE')).success).toBe(false);
    const conv = await convertQuoteToInvoice(q.id);
    expect(conv.success).toBe(false);
    expect(conv.error).toMatch(/brouillon/);
    const gen = await updateQuote(q.id, { clientId, clientName: 'Client L5 (fictif)', date: '2026-11-24', validUntil: '2026-12-31', discount: 0, items: line, status: 'EN_ATTENTE' } as Parameters<typeof updateQuote>[1]);
    expect(gen.success, (gen as { error?: string }).error).toBe(true);
    expect((db.prepare('SELECT status FROM quotes WHERE id = ?').get(q.id) as { status: string }).status).toBe('EN_ATTENTE');
  });
});

describe('Poste partagé', () => {
  it('les notifications lues sont propres à chaque utilisateur', () => {
    const s = useStore.getState();
    useStore.setState({ readNotificationIds: [], readNotificationIdsByUser: {}, notificationReadOwnerId: null });
    s.loadNotificationReadStateForUser('op1-l5');
    useStore.getState().markNotificationRead('retard-FAC-001');
    useStore.getState().loadNotificationReadStateForUser('op2-l5');
    expect(useStore.getState().readNotificationIds).toEqual([]);
    useStore.getState().loadNotificationReadStateForUser('op1-l5');
    expect(useStore.getState().readNotificationIds).toEqual(['retard-FAC-001']);
  });

  it('aucun brouillon de document n\'est enregistré dans le stockage du poste', () => {
    const partialize = useStore.persist.getOptions().partialize!;
    const persisted = partialize(useStore.getState()) as Record<string, unknown>;
    expect(Object.keys(persisted).sort()).toEqual(['readNotificationIdsByUser', 'viewFormat']);
  });
});
