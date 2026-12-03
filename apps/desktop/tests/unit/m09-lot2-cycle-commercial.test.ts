/**
 * Mission 09, lot 2 — cohérence du cycle commercial (2026-11-24).
 *  - C7 : une seule règle de validité des devis (jusqu'à la fin du jour validUntil, heure locale).
 *  - C3 : la conversion d'un devis applique les contrôles de l'éditeur (client actif, stock) et n'avale plus
 *         les erreurs de stock.
 *  - Devis pour client inactif refusé (création et modification).
 *  - Statuts « Envoyé » et « Refusé » (décision de l'utilisateur), transitions contrôlées.
 *  - Normalisation des statuts (migration 0014) et classement des clients sans les factures annulées.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import Database from 'better-sqlite3';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { isQuoteValidityExpired, effectiveQuoteStatus } from '@/lib/utils/quote-validity';
import { createClient, updateClient } from '@/app/actions/client.actions';
import { createService } from '@/app/actions/service.actions';
import { createQuote, updateQuote, getQuotes, updateQuoteStatus, convertQuoteToInvoice } from '@/app/actions/quote.actions';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { migration0014 } from '@/lib/db/migrations/0014_normalize_document_statuses';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m09-l2';
const ADMIN = { userId: 'admin-l2', name: 'Admin L2', role: 'admin', tenantId: TENANT };
const actAs = () => vi.mocked(authApi.getSession).mockResolvedValue(ADMIN as never);
let clientId = '';

type R = { success: boolean; error?: string; data?: { id: string } };
async function devis(validUntil: string, items = [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }], client = clientId) {
  await actAs();
  return createQuote({ clientId: client, clientName: 'Client L2 (fictif)', date: '2026-11-20', validUntil, discount: 0, items } as Parameters<typeof createQuote>[0]) as Promise<R>;
}
const statusOf = async (id: string) => ((await getQuotes()).data as Array<{ id: string; status: string }>).find((q) => q.id === id)?.status;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-24T10:00:00'));
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'services', 'clients', 'audit_logs', 'sequences']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES ('admin-l2', 'admin_l2', 'hash', 'Admin L2', 'admin@l2.test', 'admin', 1, '${TENANT}')`).run();
  await actAs();
  const c = await createClient({ name: 'Client L2 (fictif)', phone: '+241 000 00 02' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});
afterEach(() => vi.useRealTimers());

describe('C7 — une seule règle de validité', () => {
  it('valable pendant toute sa dernière journée, expiré le lendemain', () => {
    expect(isQuoteValidityExpired('2026-11-24', '2026-11-24')).toBe(false);
    expect(isQuoteValidityExpired('2026-11-23', '2026-11-24')).toBe(true);
    expect(isQuoteValidityExpired(null, '2026-11-24')).toBe(false);
  });

  it('un devis refusé ou brouillon garde son statut même après sa date de validité', () => {
    expect(effectiveQuoteStatus('REFUSE', '2026-01-01', '2026-11-24')).toBe('REFUSE');
    expect(effectiveQuoteStatus('draft', '2026-01-01', '2026-11-24')).toBe('draft');
    expect(effectiveQuoteStatus('ENVOYE', '2026-01-01', '2026-11-24')).toBe('EXPIRED');
  });

  it('le dernier jour de validité, le devis est affiché en cours et reste convertible', async () => {
    const q = await devis('2026-11-24');
    expect(await statusOf(q.data!.id)).toBe('EN_ATTENTE');
    const conv = await convertQuoteToInvoice(q.data!.id);
    expect(conv.success, conv.error).toBe(true);
  });

  it('le lendemain, il est expiré et la conversion est refusée', async () => {
    const q = await devis('2026-11-23');
    expect(await statusOf(q.data!.id)).toBe('EXPIRED');
    const conv = await convertQuoteToInvoice(q.data!.id);
    expect(conv.success).toBe(false);
    expect(conv.error).toMatch(/expiré/);
  });
});

describe('C3 — conversion alignée sur l\'éditeur de facture', () => {
  async function article(stock: number) {
    await actAs();
    const s = await createService({ name: 'Extincteur L2 (fictif)', category: 'Marchandises', unitPrice: 10_000, trackStock: 1, stockQuantity: stock, minStockAlert: 1 } as Parameters<typeof createService>[0]);
    return (s as { data: { id: string } }).data.id;
  }

  it('stock insuffisant : conversion refusée, aucune facture ni numéro consommé', async () => {
    const svc = await article(2);
    const q = await devis('2026-12-31', [{ serviceId: svc, description: 'Extincteur', quantity: 5, unitPrice: 10_000 } as never]);
    const conv = await convertQuoteToInvoice(q.data!.id);
    expect(conv.success).toBe(false);
    expect(conv.error).toMatch(/Stock insuffisant/);
    expect((db.prepare('SELECT COUNT(*) AS c FROM invoices').get() as { c: number }).c).toBe(0);
    expect(db.prepare("SELECT * FROM sequences WHERE name = 'invoice'").get()).toBeUndefined();
  });

  it('stock suffisant : facture émise et stock déduit par un mouvement tracé', async () => {
    const svc = await article(5);
    const q = await devis('2026-12-31', [{ serviceId: svc, description: 'Extincteur', quantity: 2, unitPrice: 10_000 } as never]);
    const conv = await convertQuoteToInvoice(q.data!.id);
    expect(conv.success, conv.error).toBe(true);
    expect((db.prepare('SELECT stockQuantity AS q FROM services WHERE id = ?').get(svc) as { q: number }).q).toBe(3);
  });

  it('client devenu inactif : conversion refusée', async () => {
    const q = await devis('2026-12-31');
    db.prepare("UPDATE clients SET status = 'inactive' WHERE id = ?").run(clientId);
    const conv = await convertQuoteToInvoice(q.data!.id);
    expect(conv.success).toBe(false);
    expect(conv.error).toMatch(/inactif/);
  });
});

describe('Devis pour un client inactif', () => {
  it('refusé à la création et à la modification', async () => {
    const ok = await devis('2026-12-31');
    await actAs();
    const inactive = await createClient({ name: 'Client Inactif (fictif)', phone: '+241 000 00 09', status: 'inactive' } as Parameters<typeof createClient>[0]);
    const inactiveId = (inactive as { data: { id: string } }).data.id;
    const creation = await devis('2026-12-31', undefined, inactiveId);
    expect(creation.success).toBe(false);
    expect(creation.error).toMatch(/inactif/);
    await actAs();
    const modification = await updateQuote(ok.data!.id, { clientId: inactiveId, clientName: 'Client Inactif (fictif)', date: '2026-11-20', validUntil: '2026-12-31', discount: 0, items: [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }] } as Parameters<typeof updateQuote>[1]);
    expect(modification.success).toBe(false);
    expect(modification.error).toMatch(/inactif/);
    void updateClient;
  });
});

describe('Statuts « Envoyé » et « Refusé »', () => {
  it('en attente → envoyé → refusé ; un devis refusé ne revient pas en arrière', async () => {
    const q = await devis('2026-12-31');
    await actAs();
    expect((await updateQuoteStatus(q.data!.id, 'ENVOYE')).success).toBe(true);
    expect(await statusOf(q.data!.id)).toBe('ENVOYE');
    expect((await updateQuoteStatus(q.data!.id, 'REFUSE')).success).toBe(true);
    const retour = await updateQuoteStatus(q.data!.id, 'ENVOYE');
    expect(retour.success).toBe(false);
    const audit = (db.prepare("SELECT COUNT(*) AS c FROM audit_logs WHERE entityType = 'quote' AND details LIKE 'Changement de statut devis%'").get() as { c: number }).c;
    expect(audit).toBe(2);
  });
});

describe('Indicateurs', () => {
  it('le classement des clients exclut les factures annulées (statut CANCELLED)', () => {
    db.prepare(`INSERT INTO invoices (id, number, clientId, clientName, date, subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id)
      VALUES ('i1', 'FAC-001/TST/2026', ?, 'Client L2 (fictif)', '2026-11-20', 100, 0, 100, 0, 0, 0, 100, 'PAID', 'admin-l2', ?),
             ('i2', 'FAC-002/TST/2026', ?, 'Client L2 (fictif)', '2026-11-21', 900, 0, 900, 0, 0, 0, 900, 'CANCELLED', 'admin-l2', ?)`).run(clientId, TENANT, clientId, TENANT);
    const top = MetricsRepository.getTopClients('admin-l2', 'admin', TENANT) as Array<{ clientName: string; totalRevenue: number }>;
    expect(top.find((c) => c.clientName === 'Client L2 (fictif)')?.totalRevenue).toBe(100);
  });
});

describe('Migration 0014 — normalisation des statuts', () => {
  it('recalcule les statuts de facture hérités et uniformise la casse ; idempotente', () => {
    const mem = new Database(':memory:');
    mem.exec(`
      CREATE TABLE invoices (id TEXT PRIMARY KEY, total REAL, status TEXT, updated_at TEXT);
      CREATE TABLE payments (id TEXT, invoiceId TEXT, amount REAL, deletedAt TEXT);
      CREATE TABLE credit_notes (id TEXT, invoiceId TEXT, total REAL, deletedAt TEXT);
      CREATE TABLE quotes (id TEXT PRIMARY KEY, status TEXT, updated_at TEXT);
      INSERT INTO invoices VALUES ('retard', 1000, 'OVERDUE', NULL), ('partiel', 1000, 'OVERDUE', NULL),
        ('annulee', 1000, 'cancelled', NULL), ('payee', 1000, 'paid', NULL), ('brouillon', 1000, 'BROUILLON', NULL), ('ok', 1000, 'UNPAID', NULL);
      INSERT INTO payments VALUES ('p1', 'partiel', 400, NULL), ('p2', 'payee', 1000, NULL);
      INSERT INTO quotes VALUES ('q1', 'EXPIRE', NULL), ('q2', 'sent', NULL), ('q3', 'EN_ATTENTE', NULL);
    `);
    migration0014.up(mem);
    const st = (id: string) => (mem.prepare('SELECT status FROM invoices WHERE id = ?').get(id) as { status: string }).status;
    expect([st('retard'), st('partiel'), st('annulee'), st('payee'), st('brouillon'), st('ok')]).toEqual(['UNPAID', 'PARTIALLY_PAID', 'CANCELLED', 'PAID', 'draft', 'UNPAID']);
    expect((mem.prepare("SELECT updated_at FROM invoices WHERE id = 'retard'").get() as { updated_at: string | null }).updated_at).not.toBeNull();
    expect((mem.prepare("SELECT updated_at FROM invoices WHERE id = 'ok'").get() as { updated_at: string | null }).updated_at).toBeNull();
    const qs = mem.prepare('SELECT id, status FROM quotes ORDER BY id').all();
    expect(qs).toEqual([{ id: 'q1', status: 'EXPIRED' }, { id: 'q2', status: 'ENVOYE' }, { id: 'q3', status: 'EN_ATTENTE' }]);
    migration0014.up(mem);
    expect(st('partiel')).toBe('PARTIALLY_PAID');
  });
});
