/**
 * Chasse aux bugs du 24/12/2026 (ADR-0102) — régressions des correctifs B1, B2, B3.
 *  - B3 : un compteur de numérotation en retard sur la table (numéro déjà pris, même par une ligne supprimée)
 *    ne bloque plus l'émission ; l'aperçu « N° prévisionnel » annonce le numéro réellement attribué.
 *  - B1 : une facture entièrement couverte par avoir s'affiche « Annulée (Avoir) », pas « Non payé ».
 *  - B2 : la moyenne mensuelle de repli divise par les mois réellement couverts.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { getNextNumber, peekNextNumber } from '@/lib/api/numbering';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice, getProvisionalInvoiceNumber } from '@/app/actions/invoice.actions';
import { getInvoiceStatusVariant } from '@workspace/ui/components/status-badge';
import { monthsSpanned } from '@/lib/repositories/MetricsRepository';
import { getErrorMessage } from '@/lib/utils/action-error';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-chasse-1224';
const ADMIN = { userId: 'admin-1224', name: 'Admin 1224', role: 'admin', tenantId: TENANT };
const actAs = () => vi.mocked(authApi.getSession).mockResolvedValue(ADMIN as never);
const seq = () => db.prepare("SELECT current_value, last_year FROM sequences WHERE name = 'invoice'").get() as { current_value: number; last_year: number } | undefined;
const setSeq = (value: number, year = 2026) =>
  db.prepare("INSERT OR REPLACE INTO sequences (name, current_value, last_year) VALUES ('invoice', ?, ?)").run(value, year);
let clientId = '';

/** Facture déjà numérotée (éventuellement supprimée), insérée sans passer par le compteur. */
function insertTakenInvoice(number: string, deleted = false) {
  db.prepare(
    `INSERT INTO invoices (id, number, clientId, clientName, date, status, subtotal, total, tenant_id, deletedAt)
     VALUES (?, ?, ?, 'Client fictif', '2026-11-13', 'UNPAID', 10000, 10000, ?, ?)`,
  ).run(`taken-${number}`, number, clientId, TENANT, deleted ? '2026-11-14T00:00:00Z' : null);
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-24T10:00:00+01:00'));
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'audit_logs', 'sequences']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('admin-1224', 'admin_1224', 'hash', 'Admin 1224', 'admin@1224.test', 'admin', 1, '${TENANT}')`).run();
  await actAs();
  const c = await createClient({ name: 'Client fictif', phone: '+241 000 00 24' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});
afterEach(() => vi.useRealTimers());

describe('B3 — numérotation recalée sur les numéros déjà pris', () => {
  it('saute un numéro porté par une facture supprimée et recale le compteur', () => {
    setSeq(66);
    insertTakenInvoice('FAC-067/TST/2026', true);
    expect(getNextNumber('invoice', '2026-12-24')).toBe('FAC-068/TST/2026');
    expect(seq()).toEqual({ current_value: 68, last_year: 2026 });
  });

  it('saute plusieurs numéros consécutifs déjà pris', () => {
    setSeq(1);
    insertTakenInvoice('FAC-002/TST/2026');
    insertTakenInvoice('FAC-003/TST/2026', true);
    expect(getNextNumber('invoice', '2026-12-24')).toBe('FAC-004/TST/2026');
  });

  it('l\'aperçu annonce le même numéro sans toucher au compteur', () => {
    setSeq(66);
    insertTakenInvoice('FAC-067/TST/2026', true);
    expect(peekNextNumber('invoice', '2026-12-24')).toBe('FAC-068/TST/2026');
    expect(peekNextNumber('invoice', '2026-12-24')).toBe('FAC-068/TST/2026');
    expect(seq()).toEqual({ current_value: 66, last_year: 2026 });
  });

  it('aperçu sans séquence : n\'en crée aucune', () => {
    expect(peekNextNumber('invoice', '2026-12-24')).toBe('FAC-001/TST/2026');
    expect(seq()).toBeUndefined();
  });

  it('séquence absente mais numéro 001 déjà pris : la série démarre au premier libre', () => {
    insertTakenInvoice('FAC-001/TST/2026');
    expect(getNextNumber('invoice', '2026-12-24')).toBe('FAC-002/TST/2026');
    expect(seq()).toEqual({ current_value: 2, last_year: 2026 });
  });

  it('passage d\'année : la série repart à 1 sans être gênée par les numéros de l\'année précédente', () => {
    setSeq(66);
    insertTakenInvoice('FAC-001/TST/2026');
    expect(getNextNumber('invoice', '2027-01-02')).toBe('FAC-001/TST/2027');
    expect(seq()).toEqual({ current_value: 1, last_year: 2027 });
  });

  it('refuse toujours de rouvrir une année close', () => {
    setSeq(3, 2027);
    expect(() => peekNextNumber('invoice', '2026-12-24')).toThrow(/La numérotation de 2027 a déjà commencé/);
  });

  it('l\'émission réussit malgré un compteur en retard (cas réel du 24/12 : séquence 66, FAC-067 supprimée)', async () => {
    setSeq(66);
    insertTakenInvoice('FAC-067/TST/2026', true);
    await actAs();
    const preview = await getProvisionalInvoiceNumber('2026-12-24');
    expect(preview).toMatchObject({ success: true, data: 'FAC-068/TST/2026' });
    await actAs();
    const res = (await createInvoice({
      clientId, clientName: 'Client fictif', date: '2026-12-24', discount: 0,
      items: [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }],
    } as Parameters<typeof createInvoice>[0])) as { success: boolean; error?: string; data?: { number: string } };
    expect(res.success, res.error).toBe(true);
    expect(res.data!.number).toBe('FAC-068/TST/2026');
  });

  it('l\'aperçu serveur exige une session', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(null as never);
    const res = await getProvisionalInvoiceNumber('2026-12-24');
    expect(res.success).toBe(false);
  });

  it('un conflit d\'unicité SQLite est traduit en message lisible', () => {
    const msg = getErrorMessage(new Error('UNIQUE constraint failed: invoices.number'));
    expect(msg).not.toMatch(/UNIQUE constraint/);
    expect(msg).toMatch(/réessayez/);
    expect(getErrorMessage(new Error('Autre erreur'))).toBe('Autre erreur');
  });
});

type VariantInfo = Parameters<typeof getInvoiceStatusVariant>[0];
const variant = (status: string, info: { total: number; paidAmount: number; creditedAmount?: number }) =>
  getInvoiceStatusVariant({ ...info, status: status as VariantInfo['status'], remainingAmount: Math.max(0, info.total - info.paidAmount - (info.creditedAmount ?? 0)) });

describe('B1 — badge d\'une facture annulée par avoir', () => {
  it('statut CANCELLED → « invoice-cancelled »', () => {
    expect(variant('CANCELLED', { total: 10_000, paidAmount: 0 })).toBe('invoice-cancelled');
  });

  it('facture entièrement couverte par avoir, rien encaissé → annulée, pas « Non payé »', () => {
    expect(variant('UNPAID', { total: 10_000, paidAmount: 0, creditedAmount: 10_000 })).toBe('invoice-cancelled');
  });

  it('paiement + avoir couvrant le total → payée ; couverture partielle → partielle', () => {
    expect(variant('PARTIAL', { total: 10_000, paidAmount: 4_000, creditedAmount: 6_000 })).toBe('invoice-paid');
    expect(variant('UNPAID', { total: 10_000, paidAmount: 0, creditedAmount: 3_000 })).toBe('invoice-partial');
    expect(variant('UNPAID', { total: 10_000, paidAmount: 0 })).toBe('invoice-unpaid');
  });

  it('un brouillon reste un brouillon', () => {
    expect(variant('DRAFT', { total: 10_000, paidAmount: 0 })).toBe('invoice-draft');
  });
});

describe('B2 — mois couverts par la moyenne de repli', () => {
  it('compte les mois calendaires bornes comprises, au moins 1', () => {
    expect(monthsSpanned('2026-03-15', '2026-03-20')).toBe(1);
    expect(monthsSpanned('2026-01-31', '2026-03-01')).toBe(3);
    expect(monthsSpanned('2025-11-10', '2026-02-02')).toBe(4);
    expect(monthsSpanned(null, null)).toBe(1);
  });
});
