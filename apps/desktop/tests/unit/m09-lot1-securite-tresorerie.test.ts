/**
 * Mission 09, lot 1 — sécurité et trésorerie (2026-11-24).
 *  - C1 : le délai d'inactivité de session (Paramètres > Sécurité) est appliqué.
 *  - C2 : rembourser un avoir est réservé à l'administrateur et limité au trop-perçu réel.
 *  - Gardes : pas d'avoir sur un brouillon ; garde « facture annulée » insensible à la casse.
 * Base SQLite en mémoire (tests/setup.ts).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import {
  registerIdleTimeoutResolver,
  resetSessionActivityForTests,
  sessionActivityKey,
  touchSession,
  IDLE_GRACE_MS,
} from '@/lib/api/session-activity';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice } from '@/app/actions/invoice.actions';
import { createPayment } from '@/app/actions/payment.actions';
import { createCreditNote, refundCreditNoteAction } from '@/app/actions/credit-note.actions';
import { isCreditNoteRefundDue } from '@/lib/utils/counters';
import type { CreditNote, Invoice } from '@/lib/store';

// ───────────────────────────────── C1 : délai d'inactivité ─────────────────────────────────
describe('C1 — délai d\'inactivité de session', () => {
  const { getSession, signSession } = authApi as typeof import('@/lib/api/auth');
  let realGetSession: typeof getSession;
  const T0 = new Date('2026-11-24T08:00:00.000Z').getTime();
  const minutes = (n: number) => n * 60_000;

  beforeEach(async () => {
    realGetSession = (await vi.importActual<typeof import('@/lib/api/auth')>('@/lib/api/auth')).getSession;
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(T0);
    resetSessionActivityForTests();
  });
  afterEach(() => {
    vi.useRealTimers();
    resetSessionActivityForTests();
  });

  async function cookieFor(userId: string) {
    const actual = await vi.importActual<typeof import('@/lib/api/auth')>('@/lib/api/auth');
    const payload = { userId, name: 'Test', role: 'admin', tenantId: 't1', exp: Date.now() + 7 * 24 * 3_600_000 };
    const signed = await actual.signSession(Buffer.from(JSON.stringify(payload)).toString('base64'));
    return { cookie: signed, key: sessionActivityKey(payload) };
  }

  it('une session inactive au-delà du délai est refusée, même si le cookie est encore valable', async () => {
    registerIdleTimeoutResolver(() => 15);
    const { cookie } = await cookieFor('u-idle');
    expect(await realGetSession(cookie)).not.toBeNull(); // première rencontre : activité = maintenant
    vi.setSystemTime(T0 + minutes(15) + IDLE_GRACE_MS + 1_000);
    expect(await realGetSession(cookie)).toBeNull();
  });

  it('seule l\'activité réelle prolonge la session ; les appels de fond ne la prolongent pas', async () => {
    registerIdleTimeoutResolver(() => 15);
    const { cookie, key } = await cookieFor('u-actif');
    await realGetSession(cookie);
    vi.setSystemTime(T0 + minutes(10));
    touchSession(key); // activité clavier/souris signalée par l'interface
    vi.setSystemTime(T0 + minutes(20));
    expect(await realGetSession(cookie)).not.toBeNull(); // 10 min depuis la dernière activité
    // Appels de fond (synchronisation) : ils lisent la session sans la prolonger.
    vi.setSystemTime(T0 + minutes(24));
    await realGetSession(cookie);
    vi.setSystemTime(T0 + minutes(25) + IDLE_GRACE_MS + 1_000);
    expect(await realGetSession(cookie)).toBeNull();
  });

  it('réglage « Jamais » (0) : aucune expiration pour inactivité', async () => {
    registerIdleTimeoutResolver(() => 0);
    const { cookie } = await cookieFor('u-jamais');
    await realGetSession(cookie);
    vi.setSystemTime(T0 + minutes(24 * 60));
    expect(await realGetSession(cookie)).not.toBeNull();
  });

  it('sans réglage disponible (base pas encore chargée), aucune expiration n\'est imposée', async () => {
    const { cookie } = await cookieFor('u-sans-reglage');
    vi.setSystemTime(T0 + minutes(500));
    expect(await realGetSession(cookie)).not.toBeNull();
  });

  // signSession est utilisé via importActual ; la référence ci-dessous évite l'avertissement « inutilisé ».
  void signSession;
});

// ───────────────────────────── C2 et gardes : avoirs et remboursements ─────────────────────────────
vi.mock('@/lib/api/auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/api/auth')>()),
  getSession: vi.fn(),
}));

const TENANT = 'tenant-m09-l1';
const ADMIN = { userId: 'admin-l1', name: 'Admin L1', role: 'admin', tenantId: TENANT };
const USER = { userId: 'user-l1', name: 'Opérateur L1', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const refundsOf = (invoiceId: string) =>
  (db.prepare("SELECT COALESCE(SUM(amount), 0) AS s FROM ledger_entries WHERE linkedInvoiceId = ? AND type = 'OUT' AND category = 'Remboursement Avoir Client' AND deletedAt IS NULL").get(invoiceId) as { s: number }).s;

let clientId = '';

async function facture(montantHT: number, extra: Record<string, unknown> = {}) {
  await actAs(USER);
  const r = await createInvoice({ clientId, clientName: 'Client L1 (fictif)', date: '2026-11-24', discount: 0, items: [{ description: 'Prestation', quantity: 1, unitPrice: montantHT }], ...extra } as Parameters<typeof createInvoice>[0]);
  expect(r.success, String((r as { error?: string }).error)).toBe(true);
  return (r as { data: { id: string; total: number } }).data;
}
async function avoir(invoiceId: string, montantHT: number) {
  await actAs(USER);
  const r = await createCreditNote({ invoiceId, reason: 'Geste commercial', items: [{ description: 'Remise', quantity: 1, unitPrice: montantHT }] } as Parameters<typeof createCreditNote>[0]);
  const res = r as { success: boolean; error?: string; data?: { id: string; total: number } };
  if (res.success && res.data) {
    const row = db.prepare('SELECT total FROM credit_notes WHERE id = ?').get(res.data.id) as { total: number };
    res.data = { ...res.data, total: Math.round(row.total) };
  }
  return res;
}

describe('C2 — remboursement d\'un avoir', () => {
  beforeEach(async () => {
    for (const t of ['credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'clients', 'audit_logs']) db.prepare(`DELETE FROM ${t}`).run();
    db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
    db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
      ('admin-l1', 'admin_l1', 'hash', 'Admin L1', 'admin@l1.test', 'admin', 1, '${TENANT}'),
      ('user-l1', 'user_l1', 'hash', 'Opérateur L1', 'user@l1.test', 'user', 1, '${TENANT}')`).run();
    await actAs(ADMIN);
    const c = await createClient({ name: 'Client L1 (fictif)', phone: '+241 000 00 01' } as Parameters<typeof createClient>[0]);
    clientId = (c as { data: { id: string } }).data.id;
  });

  it('l\'opérateur ne peut plus rembourser', async () => {
    const inv = await facture(100_000);
    await actAs(USER);
    await createPayment({ invoiceId: inv.id, amount: inv.total, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    const note = await avoir(inv.id, 10_000);
    await actAs(USER);
    const r = await refundCreditNoteAction(note.data!.id);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/administrateur/);
    expect(refundsOf(inv.id)).toBe(0);
  });

  it('facture impayée : l\'avoir est imputé, aucun remboursement ni sortie de caisse', async () => {
    const inv = await facture(100_000);
    const note = await avoir(inv.id, 30_000);
    await actAs(ADMIN);
    const r = await refundCreditNoteAction(note.data!.id);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/Aucun remboursement dû/);
    expect(refundsOf(inv.id)).toBe(0);
  });

  it('facture payée en totalité : le remboursement est égal à l\'avoir, inscrit au livre', async () => {
    const inv = await facture(100_000);
    await actAs(USER);
    await createPayment({ invoiceId: inv.id, amount: inv.total, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    const note = await avoir(inv.id, 10_000);
    await actAs(ADMIN);
    const r = await refundCreditNoteAction(note.data!.id);
    expect(r.success, r.error).toBe(true);
    expect(refundsOf(inv.id)).toBe(note.data!.total);
  });

  it('paiement partiel : le remboursement est plafonné au trop-perçu réel', async () => {
    const inv = await facture(100_000);
    const partiel = inv.total - 20_000;
    await actAs(USER);
    await createPayment({ invoiceId: inv.id, amount: partiel, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    const note = await avoir(inv.id, 40_000); // TTC de l'avoir > 20 000 restant dû
    const tropPercu = partiel + note.data!.total - inv.total;
    expect(tropPercu).toBeGreaterThan(0);
    expect(tropPercu).toBeLessThan(note.data!.total);
    await actAs(ADMIN);
    const r = await refundCreditNoteAction(note.data!.id);
    expect(r.success, r.error).toBe(true);
    expect(refundsOf(inv.id)).toBe(tropPercu);
  });

  it('un second avoir ne rembourse que le trop-perçu restant', async () => {
    const inv = await facture(100_000);
    await actAs(USER);
    await createPayment({ invoiceId: inv.id, amount: inv.total, paymentMethod: 'Espèces', date: '2026-11-24' } as Parameters<typeof createPayment>[0]);
    const a1 = await avoir(inv.id, 10_000);
    await actAs(ADMIN);
    expect((await refundCreditNoteAction(a1.data!.id)).success).toBe(true);
    const a2 = await avoir(inv.id, 5_000);
    await actAs(ADMIN);
    expect((await refundCreditNoteAction(a2.data!.id)).success).toBe(true);
    expect(refundsOf(inv.id)).toBe(a1.data!.total + a2.data!.total);
  });
});

describe('Gardes sur la création d\'un avoir', () => {
  it('refuse un avoir sur une facture brouillon', async () => {
    const inv = await facture(50_000, { status: 'DRAFT' });
    const r = await avoir(inv.id, 10_000);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/brouillon/);
  });

  it('refuse un avoir sur une facture annulée, statut écrit en majuscules', async () => {
    const inv = await facture(50_000);
    db.prepare("UPDATE invoices SET status = 'CANCELLED' WHERE id = ?").run(inv.id);
    const r = await avoir(inv.id, 10_000);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/déjà annulée/);
  });
});

describe('Règle partagée « remboursement dû » (écrans, notifications, badge)', () => {
  const inv = (payments: number[]): Invoice => ({ id: 'f1', total: 118_000, payments: payments.map((amount, i) => ({ id: `p${i}`, amount })) } as unknown as Invoice);
  const note = (total: number, status = 'open'): CreditNote => ({ id: `a${total}`, invoiceId: 'f1', total, status } as unknown as CreditNote);

  it('avoir ouvert sur facture impayée : imputé, pas à rembourser', () => {
    const a = note(30_000);
    expect(isCreditNoteRefundDue(a, [inv([])], [a])).toBe(false);
  });

  it('avoir ouvert sur facture soldée : à rembourser', () => {
    const a = note(11_800);
    expect(isCreditNoteRefundDue(a, [inv([118_000])], [a])).toBe(true);
  });

  it('avoir déjà remboursé (applied) : plus à rembourser', () => {
    const a = note(11_800, 'applied');
    expect(isCreditNoteRefundDue(a, [inv([118_000])], [a])).toBe(false);
  });
});
