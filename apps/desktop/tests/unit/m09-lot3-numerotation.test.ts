/**
 * Mission 09, lot 3 — numérotation fiscale des factures (décision du 2026-11-24).
 *  - Un brouillon n'a qu'une référence provisoire (BRO-…) : il ne consomme aucun numéro définitif.
 *  - Le numéro définitif est attribué à l'émission ; son année est celle de la date de la facture.
 *  - Garde chronologique : ni date future, ni date antérieure à la dernière facture émise.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { createClient } from '@/app/actions/client.actions';
import { createInvoice, updateInvoice, deleteInvoice } from '@/app/actions/invoice.actions';
import { createQuote, convertQuoteToInvoice } from '@/app/actions/quote.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m09-l3';
const ADMIN = { userId: 'admin-l3', name: 'Admin L3', role: 'admin', tenantId: TENANT };
const actAs = () => vi.mocked(authApi.getSession).mockResolvedValue(ADMIN as never);
let clientId = '';

const line = [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }];
async function facture(date: string, status?: string) {
  await actAs();
  return createInvoice({ clientId, clientName: 'Client L3 (fictif)', date, discount: 0, items: line, ...(status ? { status } : {}) } as Parameters<typeof createInvoice>[0]) as Promise<{ success: boolean; error?: string; data?: { id: string; number: string } }>;
}
const seq = () => (db.prepare("SELECT current_value, last_year FROM sequences WHERE name = 'invoice'").get() as { current_value: number; last_year: number } | undefined);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00+01:00'));
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'audit_logs', 'sequences']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('admin-l3', 'admin_l3', 'hash', 'Admin L3', 'admin@l3.test', 'admin', 1, '${TENANT}')`).run();
  await actAs();
  const c = await createClient({ name: 'Client L3 (fictif)', phone: '+241 000 00 03' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});
afterEach(() => vi.useRealTimers());

describe('C4 — brouillons sans numéro définitif', () => {
  it('un brouillon reçoit une référence provisoire et ne consomme pas la série', async () => {
    const f1 = await facture('2026-11-24');
    const brouillon = await facture('2026-11-24', 'DRAFT');
    expect(brouillon.data!.number).toMatch(/^BRO-[0-9A-F]{10}$/);
    const f2 = await facture('2026-11-24');
    expect(f1.data!.number).toBe('FAC-001/TST/2026');
    expect(f2.data!.number).toBe('FAC-002/TST/2026');
  });

  it('supprimer un brouillon ne laisse aucun trou', async () => {
    await facture('2026-11-24');
    const brouillon = await facture('2026-11-24', 'DRAFT');
    await actAs();
    expect((await deleteInvoice(brouillon.data!.id)).success).toBe(true);
    const f = await facture('2026-11-24');
    expect(f.data!.number).toBe('FAC-002/TST/2026');
  });

  it('le brouillon reçoit le numéro suivant à son émission, à sa place dans la série', async () => {
    await facture('2026-11-24');
    const brouillon = await facture('2026-11-24', 'DRAFT');
    await facture('2026-11-24');
    await actAs();
    const emis = await updateInvoice(brouillon.data!.id, { clientId, clientName: 'Client L3 (fictif)', date: '2026-11-24', discount: 0, items: line, status: 'UNPAID' } as Parameters<typeof updateInvoice>[1]);
    expect(emis.success, (emis as { error?: string }).error).toBe(true);
    const row = db.prepare('SELECT number, status FROM invoices WHERE id = ?').get(brouillon.data!.id) as { number: string; status: string };
    expect(row).toEqual({ number: 'FAC-003/TST/2026', status: 'UNPAID' });
  });
});

describe('Année du numéro = année de la date de la facture, avec garde chronologique', () => {
  it('début janvier : une facture datée du 31/12 prend le numéro de l\'année précédente, puis la série de l\'année démarre', async () => {
    vi.setSystemTime(new Date('2027-01-05T10:00:00+01:00'));
    const decembre = await facture('2026-12-31');
    expect(decembre.data!.number).toBe('FAC-001/TST/2026');
    const janvier = await facture('2027-01-05');
    expect(janvier.data!.number).toBe('FAC-001/TST/2027');
    expect(seq()).toEqual({ current_value: 1, last_year: 2027 });
  });

  it('refuse une date antérieure à la dernière facture émise ; accepte le même jour', async () => {
    await facture('2026-11-20');
    const avant = await facture('2026-11-19');
    expect(avant.success).toBe(false);
    expect(avant.error).toMatch(/antérieure à celle de la dernière facture émise \(FAC-001\/TST\/2026, du 20\/11\/2026\)/);
    const memeJour = await facture('2026-11-20');
    expect(memeJour.success).toBe(true);
  });

  it('refuse une date dans le futur', async () => {
    const futur = await facture('2026-11-25');
    expect(futur.success).toBe(false);
    expect(futur.error).toMatch(/futur/);
    expect(seq()).toBeUndefined(); // aucun numéro consommé
  });

  it('un brouillon peut être daté librement ; la garde s\'applique à son émission', async () => {
    await facture('2026-11-20');
    const brouillon = await facture('2026-11-10', 'DRAFT');
    expect(brouillon.success).toBe(true);
    await actAs();
    const emis = await updateInvoice(brouillon.data!.id, { clientId, clientName: 'Client L3 (fictif)', date: '2026-11-10', discount: 0, items: line, status: 'UNPAID' } as Parameters<typeof updateInvoice>[1]);
    expect(emis.success).toBe(false);
    expect((emis as { error?: string }).error).toMatch(/antérieure/);
    const row = db.prepare('SELECT number FROM invoices WHERE id = ?').get(brouillon.data!.id) as { number: string };
    expect(row.number).toMatch(/^BRO-/); // toujours provisoire, aucun numéro consommé
  });
});

describe('Conversion d\'un devis', () => {
  it('la facture issue d\'un devis est datée du jour local et numérotée dans la série', async () => {
    await facture('2026-11-24');
    await actAs();
    const q = await createQuote({ clientId, clientName: 'Client L3 (fictif)', date: '2026-11-24', validUntil: '2026-12-24', discount: 0, items: line } as Parameters<typeof createQuote>[0]);
    expect(q.success, (q as { error?: string }).error).toBe(true);
    const conv = await convertQuoteToInvoice((q as { data: { id: string } }).data.id);
    expect(conv.success, (conv as { error?: string }).error).toBe(true);
    const row = db.prepare("SELECT number, date FROM invoices WHERE quoteId = ?").get((q as { data: { id: string } }).data.id) as { number: string; date: string };
    expect(row).toEqual({ number: 'FAC-002/TST/2026', date: '2026-11-24' });
  });
});
