// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { updateCachedLicenseStatus } from '@/lib/api/license';
import { createClient } from '@/app/actions/client.actions';
import { createCreditNote } from '@/app/actions/credit-note.actions';
import { createInvoice, deleteInvoice, getInvoiceById, updateInvoice } from '@/app/actions/invoice.actions';
import { convertQuoteToInvoice, createQuote, getQuoteById, updateQuote } from '@/app/actions/quote.actions';
import { getLocalTodayIso } from '@/lib/utils';
import { addDaysIso } from '@/lib/utils/iso-date';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

/**
 * Consultation seule (ADR-0106, complément du 29/12) : une entreprise suspendue ou échue n'émet plus rien, quel que
 * soit le chemin. Avant, seule la création était refusée : reprendre un brouillon, convertir un devis ou annuler
 * une facture émettait encore un document.
 */
const TENANT = 'tenant-licence-1229';
const ADMIN = 'admin-licence';
const TODAY = getLocalTodayIso();
type Result = { success: boolean; error?: string; data?: any };
const call = async (promise: Promise<unknown>) => (await promise) as Result;
const ok = async (promise: Promise<unknown>) => {
  const res = await call(promise);
  expect(res.success, res.error).toBe(true);
  return res.data;
};
const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
const status = (table: string, id: string) => (db.prepare(`SELECT status FROM ${table} WHERE id = ?`).get(id) as { status: string }).status;

let clientId = '';
let draftId = '';
let issuedId = '';
let quoteId = '';
let draftQuoteId = '';
const line = { description: 'Audit', quantity: 1, unitPrice: 100_000 };
const document = (over: object = {}) => ({ clientId, clientName: 'Client fictif', date: TODAY, discount: 0, applyCss: false, applyTps: false, applyTva: false, items: [line], ...over }) as never;
const quote = (over: object = {}) => document({ validUntil: addDaysIso(TODAY, 30), ...over });

beforeEach(async () => {
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'services', 'audit_logs', 'sequences', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare("DELETE FROM sync_meta WHERE key LIKE 'license:%'").run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST', '${TENANT}')`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES (?, 'admin_licence', 'hash', 'Admin', 'admin@licence.test', 'admin', 1, ?)`).run(ADMIN, TENANT);
  vi.mocked(authApi.getSession).mockResolvedValue({ userId: ADMIN, name: 'Admin', role: 'admin', tenantId: TENANT } as never);
  clientId = (await ok(createClient({ name: 'Client fictif', phone: '+241 077 00 00 29' } as never))).id;
  issuedId = (await ok(createInvoice(document()))).id;
  draftId = (await ok(createInvoice(document({ status: 'draft' })))).id;
  quoteId = (await ok(createQuote(quote()))).id;
  draftQuoteId = (await ok(createQuote(quote({ status: 'draft' })))).id;
});

/** Tous les chemins qui créent, modifient ou émettent un document. */
const PATHS: [string, () => Promise<unknown>][] = [
  ['facture neuve', () => createInvoice(document())],
  ['brouillon de facture émis', () => updateInvoice(draftId, document({ status: 'UNPAID' }))],
  ['brouillon de facture modifié', () => updateInvoice(draftId, document({ status: 'draft', notes: 'Relu' }))],
  ['devis neuf', () => createQuote(quote())],
  ['brouillon de devis généré', () => updateQuote(draftQuoteId, quote({ status: 'EN_ATTENTE' }))],
  ['devis converti en facture', () => convertQuoteToInvoice(quoteId)],
  ['avoir neuf', () => createCreditNote({ invoiceId: issuedId, reason: 'Erreur', items: [line] } as never)],
  ['facture annulée par avoir', () => deleteInvoice(issuedId)],
];

const READ_ONLY: [string, () => void, RegExp][] = [
  ['suspendue', () => updateCachedLicenseStatus(TENANT, 'suspended'), /suspendu/i],
  ['échue depuis plus de 7 jours', () => updateCachedLicenseStatus(TENANT, 'active', `${addDaysIso(TODAY, -20)}T00:00:00Z`), /consultation seule/i],
];

describe.each(READ_ONLY)('Entreprise %s', (_label, restrict, message) => {
  it.each(PATHS)('refuse : %s', async (_name, action) => {
    const before = [count('invoices'), count('quotes'), count('credit_notes')];
    const sequences = db.prepare('SELECT * FROM sequences').all();
    restrict();
    const res = await call(action());
    expect(res.success).toBe(false);
    expect(res.error).toMatch(message);
    // Rien n'est écrit et aucun numéro n'est consommé.
    expect([count('invoices'), count('quotes'), count('credit_notes')]).toEqual(before);
    expect(db.prepare('SELECT * FROM sequences').all()).toEqual(sequences);
    expect(status('invoices', draftId).toLowerCase()).toBe('draft');
    expect(status('quotes', draftQuoteId).toLowerCase()).toBe('draft');
    expect(status('quotes', quoteId)).toBe('EN_ATTENTE');
    expect(status('invoices', issuedId)).toBe('UNPAID');
  });

  it('laisse consulter les documents et supprimer un brouillon', async () => {
    restrict();
    expect((await ok(getInvoiceById(issuedId))).id).toBe(issuedId);
    expect((await ok(getQuoteById(quoteId))).id).toBe(quoteId);
    await ok(deleteInvoice(draftId));
  });
});

describe('Licence permise', () => {
  it('période de grâce : émettre un brouillon, convertir un devis et annuler une facture restent possibles', async () => {
    updateCachedLicenseStatus(TENANT, 'active', `${addDaysIso(TODAY, -3)}T00:00:00Z`);
    await ok(updateInvoice(draftId, document({ status: 'UNPAID' })));
    await ok(updateQuote(draftQuoteId, quote({ status: 'EN_ATTENTE' })));
    await ok(convertQuoteToInvoice(quoteId));
    await ok(deleteInvoice(issuedId));
    expect(count('credit_notes')).toBe(1);
  });
});
