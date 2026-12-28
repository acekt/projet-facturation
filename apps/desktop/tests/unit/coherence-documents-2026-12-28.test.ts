// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { getCopilotContextSuggestionsAction } from '@/app/actions/ai-copilot.actions';
import { createClient } from '@/app/actions/client.actions';
import { createCreditNote } from '@/app/actions/credit-note.actions';
import { createInvoice, getProvisionalInvoiceNumber, updateInvoice } from '@/app/actions/invoice.actions';
import { createLedgerEntryAction } from '@/app/actions/ledger.actions';
import { createPayment } from '@/app/actions/payment.actions';
import { createQuote, updateQuoteStatus } from '@/app/actions/quote.actions';
import { getLocalTodayIso } from '@/lib/utils';
import { formatAuditDetails } from '@/lib/utils/auditFormatter';
import { displayCreditNoteReason, isKeptAsCredit, withOverpaymentChoice } from '@/lib/utils/credit-note-status';
import { documentDraftErrors, draftLineProblems, hasDraftErrors } from '@/lib/utils/document-draft';
import { addDaysIso } from '@/lib/utils/iso-date';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

/** Cohérence des documents, des dates et du journal (ADR-0106). Les dates suivent le jour du test. */
const TENANT = 'tenant-coherence-1228';
const ADMIN = 'admin-coherence';
const TODAY = getLocalTodayIso();
const TOMORROW = addDaysIso(TODAY, 1);
type Result = { success: boolean; error?: string; data?: any; details?: any };
const call = async (promise: Promise<unknown>) => (await promise) as Result;
const ok = async (promise: Promise<unknown>) => {
  const res = await call(promise);
  expect(res.success, res.error).toBe(true);
  return res.data;
};
const lastAudit = (entityType: string) =>
  formatAuditDetails((db.prepare('SELECT details FROM audit_logs WHERE entityType = ? ORDER BY rowid DESC LIMIT 1').get(entityType) as { details: string }).details).humanText;

let clientId = '';
const line = { description: 'Audit', quantity: 1, unitPrice: 100_000 };
const document = (over: object = {}) => ({ clientId, clientName: 'Client fictif', date: TODAY, discount: 0, applyCss: false, applyTps: false, applyTva: false, items: [line], ...over }) as never;
const invoice = (over: object = {}) => ok(createInvoice(document(over)));

beforeEach(async () => {
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'services', 'audit_logs', 'sequences', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST', '${TENANT}')`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES (?, 'admin_coherence', 'hash', 'Admin', 'admin@coherence.test', 'admin', 1, ?)`).run(ADMIN, TENANT);
  vi.mocked(authApi.getSession).mockResolvedValue({ userId: ADMIN, name: 'Admin', role: 'admin', tenantId: TENANT } as never);
  clientId = (await ok(createClient({ name: 'Client fictif', phone: '+241 077 00 00 24' } as never))).id;
});

describe('Argent reçu ou versé', () => {
  it('refuse un règlement daté du lendemain, accepte celui du jour', async () => {
    const { id } = await invoice();
    const pay = (date: string) => call(createPayment({ invoiceId: id, amount: 100_000, paymentMethod: 'Espèces', date } as never));
    const refused = await pay(TOMORROW);
    expect(refused.success).toBe(false);
    expect(refused.details.date[0]).toMatch(/futur/);
    expect(db.prepare('SELECT COUNT(*) AS n FROM ledger_entries').get()).toEqual({ n: 0 });
    expect((await pay(TODAY)).success).toBe(true);
  });

  it('applique la même règle au livre des comptes', async () => {
    const entry = (date: string) => call(createLedgerEntryAction({ date, type: 'OUT', category: 'Carburant', description: 'Carburant', amount: 5000, paymentMethod: 'Espèces' } as never));
    expect((await entry(TOMORROW)).details.date[0]).toMatch(/futur/);
    expect((await entry(TODAY)).success).toBe(true);
  });
});

describe('Date de la facture', () => {
  it('annonce avant l’émission une date qui sera refusée, pour une facture comme pour un brouillon repris', async () => {
    expect((await call(getProvisionalInvoiceNumber(TOMORROW))).error).toMatch(/futur/);
    await invoice();
    const draft = await invoice({ date: addDaysIso(TODAY, -3), status: 'draft' });
    expect((await call(getProvisionalInvoiceNumber(addDaysIso(TODAY, -3), draft.id))).error).toMatch(/antérieure/);
    expect((await call(getProvisionalInvoiceNumber(TODAY, draft.id))).data).toMatch(/^FAC-002\//);
  });
});

describe('Journal d’audit', () => {
  it('distingue un brouillon, sa modification et son émission', async () => {
    const draft = await invoice({ status: 'draft' });
    expect(lastAudit('invoice')).toMatch(/^Brouillon de facture créé : BRO-/);
    await ok(updateInvoice(draft.id, document({ status: 'draft', notes: 'Relu' })));
    expect(lastAudit('invoice')).toMatch(/^Brouillon de facture modifié : BRO-/);
    await ok(updateInvoice(draft.id, document({ status: 'UNPAID' })));
    expect(lastAudit('invoice')).toMatch(/^Facture émise à partir d'un brouillon : FAC-001\//);
    await invoice();
    expect(lastAudit('invoice')).toMatch(/^Facture émise : FAC-002\//);
  });

  it('nomme le devis et ses statuts comme à l’écran, y compris dans un refus', async () => {
    const quote = await ok(createQuote(document({ validUntil: addDaysIso(TODAY, 30) })));
    await ok(updateQuoteStatus(quote.id, 'REFUSE'));
    expect(lastAudit('quote')).toBe(`Changement de statut devis : ${quote.number} (En attente → Refusé)`);
    expect((await call(updateQuoteStatus(quote.id, 'ENVOYE'))).error).toBe('Ce devis est « Refusé » : il ne peut pas passer à « Envoyé ».');
  });
});

describe('Copilot', () => {
  it('annonce le même nombre de factures en retard que la page Factures, et un client actif', async () => {
    const late = { date: addDaysIso(TODAY, -40), dueDate: addDaysIso(TODAY, -10) };
    const first = await invoice(late);
    await invoice(late);
    await invoice({ ...late, status: 'draft' });
    await ok(createCreditNote({ invoiceId: first.id, reason: 'Annulation', items: [line] } as never));
    db.prepare(`INSERT INTO clients (id, name, status, tenant_id) VALUES ('c-inactif', 'AAA Inactif', 'inactive', ?)`).run(TENANT);
    const { suggestions } = await ok(getCopilotContextSuggestionsAction());
    expect(suggestions).toContain('⚠️ Factures en retard à relancer (1)');
    expect(suggestions.join(' ')).not.toContain('AAA Inactif');
  });
});

describe('Trop-perçu d’un avoir', () => {
  it('garde le choix de l’utilisateur quel que soit le motif, sans le montrer', () => {
    const credit = withOverpaymentChoice('Retour de marchandise', 'credit');
    expect(isKeptAsCredit(credit)).toBe(true);
    expect(displayCreditNoteReason(credit)).toBe('Retour de marchandise');
    // Un motif qui parle d'avance ne change pas « à rembourser » en crédit.
    expect(isKeptAsCredit(withOverpaymentChoice('Trop-perçu sur avance', 'refund'))).toBe(false);
    // Changer d'avis remplace le repère, il ne s'ajoute pas.
    expect(withOverpaymentChoice(credit, 'refund')).toBe('[À rembourser] Retour de marchandise');
    expect(withOverpaymentChoice(credit, null)).toBe('Retour de marchandise');
  });
});

describe('Erreurs de saisie d’un document', () => {
  const service = { id: 's1', name: 'Extincteur', unitPrice: 25_000, trackStock: 1, stockQuantity: 5 } as never;
  const item = (over: object = {}) => ({ id: 'l1', serviceId: 's1', description: 'Extincteur', quantity: 1, unitPrice: 25_000, total: 25_000, ...over }) as never;

  it('range un problème par ligne, au bon champ', () => {
    const problems = draftLineProblems([item(), item({ id: 'l2', quantity: 0, serviceId: 's2', description: 'Autre' }), item({ id: 'l3' }), item({ id: 'l4', description: '', serviceId: undefined })], [service]);
    expect(problems.map((p) => [p.line, p.field])).toEqual([[2, 'quantity'], [3, 'service'], [4, 'service']]);
    expect(draftLineProblems([item({ quantity: 1.5 })], [service])[0].message).toMatch(/nombre entier/);
  });

  it('signale le client, les dates et la remise ; un document complet n’a pas d’erreur', () => {
    const draft = { client: { status: 'active' as never }, date: TODAY, secondaryDate: TOMORROW, items: [item()], discount: 0, subtotal: 25_000 };
    expect(hasDraftErrors(documentDraftErrors('facture', draft, [service]))).toBe(false);
    const errors = documentDraftErrors('facture', { ...draft, client: null, secondaryDate: addDaysIso(TODAY, -1), discount: 30_000 }, [service]);
    expect(errors).toMatchObject({ client: 'Sélectionnez un client.', secondaryDate: expect.stringMatching(/échéance/), discount: expect.any(String) });
    expect(documentDraftErrors('devis', { ...draft, client: { status: 'inactive' as never } }, [service]).client).toMatch(/inactif/);
  });
});
