/**
 * Mission 08 — dernières anomalies ouvertes (correction demandée le 2026-11-24).
 *  - M08-007 : une modification de client ne touche que les champs transmis.
 *  - M08-008 : la modification applique la même règle d'unicité du nom que la création.
 *  - M08-016 : supprimer un avoir annule ses effets sur le stock (ou est refusé si le stock a été revendu).
 * Base SQLite en mémoire (tests/setup.ts) ; session simulée.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { createService } from '@/app/actions/service.actions';
import { recordStockMovement } from '@/app/actions/stock.actions';
import { createClient, updateClient } from '@/app/actions/client.actions';
import { createInvoice } from '@/app/actions/invoice.actions';
import { createCreditNote, deleteCreditNote } from '@/app/actions/credit-note.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-m08-fin';
const ADMIN = { userId: 'admin-fin', name: 'Admin Fin', role: 'admin', tenantId: TENANT };
const USER = { userId: 'user-fin', name: 'Opérateur Fin', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);

const stockOf = (id: string) => (db.prepare('SELECT stockQuantity AS q FROM services WHERE id = ?').get(id) as { q: number }).q;
const clientRow = (id: string) => db.prepare('SELECT name, phone, email, address, nif, rccm FROM clients WHERE id = ?').get(id);

let clientId = '';

beforeEach(async () => {
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'services', 'clients', 'audit_logs']) {
    db.prepare(`DELETE FROM ${t}`).run();
  }
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-fin', 'admin_fin', 'hash', 'Admin Fin', 'admin@fin.test', 'admin', 1, '${TENANT}'),
    ('user-fin', 'user_fin', 'hash', 'Opérateur Fin', 'user@fin.test', 'user', 1, '${TENANT}')`).run();
  await actAs(ADMIN);
  const c = await createClient({
    name: 'Client Complet (fictif)', phone: '+241 01 02 03 04', email: 'complet@fin.test',
    address: 'Franceville', nif: 'NIF-001', rccm: 'RCCM-001',
  } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});

describe('M08-007 — modification partielle d\'un client', () => {
  it('les champs non transmis sont conservés', async () => {
    const avant = clientRow(clientId) as Record<string, unknown>;
    const r = await updateClient(clientId, { name: 'Client Renommé (fictif)' } as Parameters<typeof updateClient>[1]);
    expect(r.success).toBe(true);
    expect(clientRow(clientId)).toEqual({ ...avant, name: 'Client Renommé (fictif)' });
  });

  it('un champ transmis vide est toujours effacé (fiche complète envoyée par l\'interface)', async () => {
    const r = await updateClient(clientId, {
      name: 'Client Complet (fictif)', phone: '+241 01 02 03 04', email: '', address: '', nif: '', rccm: '',
    } as Parameters<typeof updateClient>[1]);
    expect(r.success).toBe(true);
    expect(clientRow(clientId)).toMatchObject({ email: null, address: null, nif: null, rccm: null, phone: '+241 01 02 03 04' });
  });
});

describe('M08-008 — unicité du nom à la modification', () => {
  it('refuse de donner à un client le nom d\'un autre (casse et espaces ignorés)', async () => {
    const autre = await createClient({ name: 'Autre Client (fictif)', phone: '+241 05 06 07 08' } as Parameters<typeof createClient>[0]);
    const autreId = (autre as { data: { id: string } }).data.id;
    const r = await updateClient(autreId, { name: '  client complet (FICTIF) ' } as Parameters<typeof updateClient>[1]);
    expect(r.success).toBe(false);
    expect(r.error).toBe('Un client avec ce nom existe déjà');
    expect((clientRow(autreId) as { name: string }).name).toBe('Autre Client (fictif)');
  });

  it('accepte de modifier un client sans changer son propre nom', async () => {
    const r = await updateClient(clientId, { name: 'Client Complet (fictif)', phone: '+241 09 09 09 09' } as Parameters<typeof updateClient>[1]);
    expect(r.success).toBe(true);
  });
});

describe('M08-016 — suppression d\'un avoir et stock', () => {
  async function articleEtAvoir(stockInitial: number, qteFacture: number, qteAvoir: number) {
    await actAs(ADMIN);
    const s = await createService({ name: 'Extincteur Fin (fictif)', category: 'Marchandises', unitPrice: 10000, trackStock: 1, stockQuantity: stockInitial, minStockAlert: 1 } as Parameters<typeof createService>[0]);
    const serviceId = (s as { data: { id: string } }).data.id;
    const inv = await createInvoice({ clientId, clientName: 'Client Complet (fictif)', date: '2026-11-24', discount: 0, items: [{ serviceId, description: 'Extincteur', quantity: qteFacture, unitPrice: 10000 }] } as Parameters<typeof createInvoice>[0]);
    const invoiceId = (inv as { data: { id: string } }).data.id;
    const note = await createCreditNote({ invoiceId, reason: 'Retour client', items: [{ serviceId, description: 'Extincteur', quantity: qteAvoir, unitPrice: 10000 }] } as Parameters<typeof createCreditNote>[0]);
    expect(note.success, String((note as { error?: string }).error)).toBe(true);
    return { serviceId, noteId: (note as { data: { id: string; number: string } }).data.id, noteNumber: (note as { data: { number: string } }).data.number };
  }

  it('retire du stock les quantités réintégrées par l\'avoir, avec un mouvement tracé', async () => {
    const { serviceId, noteId, noteNumber } = await articleEtAvoir(10, 4, 3);
    expect(stockOf(serviceId)).toBe(9); // 10 − 4 + 3
    const r = await deleteCreditNote(noteId);
    expect(r.success).toBe(true);
    expect(stockOf(serviceId)).toBe(6); // effet de l'avoir annulé
    const mvt = db.prepare("SELECT type, quantity, previousStock, newStock, referenceDoc, notes, created_by FROM stock_movements WHERE serviceId = ? ORDER BY rowid DESC LIMIT 1").get(serviceId);
    expect(mvt).toMatchObject({ type: 'INVENTORY_OUT', quantity: 3, previousStock: 9, newStock: 6, referenceDoc: noteNumber, created_by: 'admin-fin' });
    expect((mvt as { notes: string }).notes).toContain(`Annulation de l'avoir ${noteNumber}`);
  });

  it('est refusée si le stock réintégré a déjà été revendu, sans rien modifier', async () => {
    const { serviceId, noteId } = await articleEtAvoir(5, 5, 3); // stock : 5 − 5 + 3 = 3
    await actAs(ADMIN);
    await recordStockMovement({ serviceId, type: 'INVENTORY_OUT', quantity: 2, notes: 'Vente comptoir' });
    expect(stockOf(serviceId)).toBe(1);
    const r = await deleteCreditNote(noteId);
    expect(r.success).toBe(false);
    expect(r.error).toMatch(/il n'en reste que 1 en stock/);
    expect(stockOf(serviceId)).toBe(1);
    const note = db.prepare('SELECT deletedAt FROM credit_notes WHERE id = ?').get(noteId) as { deletedAt: string | null };
    expect(note.deletedAt).toBeNull();
  });

  it('reste réservée à l\'administrateur', async () => {
    const { serviceId, noteId } = await articleEtAvoir(10, 2, 2);
    await actAs(USER);
    const r = await deleteCreditNote(noteId);
    expect(r.success).toBe(false);
    expect(stockOf(serviceId)).toBe(10);
  });
});
