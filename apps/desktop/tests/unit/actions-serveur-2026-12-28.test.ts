// @vitest-environment node
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { getPaginatedAuditLogs } from '@/app/actions/audit.actions';
import { createClient } from '@/app/actions/client.actions';
import { createCreditNote, deleteCreditNote, getCreditNoteRefundPreview } from '@/app/actions/credit-note.actions';
import { createInvoice } from '@/app/actions/invoice.actions';
import { createLedgerEntryAction, getLedgerViewDataAction } from '@/app/actions/ledger.actions';
import { createService, updateService } from '@/app/actions/service.actions';
import { updateSettings } from '@/app/actions/settings.actions';
import { createUser, deleteUser, updateUser } from '@/app/actions/user.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

/** Régressions des défauts trouvés dans les actions serveur (ADR-0106). */
const TENANT = 'tenant-actions-1228';
const ADMIN = 'admin-1228';
type Result = { success: boolean; error?: string; data?: any; details?: any };
const call = async (promise: Promise<unknown>) => (await promise) as Result;
const ok = async (promise: Promise<unknown>) => {
  const res = await call(promise);
  expect(res.success, res.error).toBe(true);
  return res.data;
};
const user = (id: string) => db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, any>;
const stock = (id: string) => (db.prepare('SELECT stockQuantity FROM services WHERE id = ?').get(id) as { stockQuantity: number }).stockQuantity;

beforeEach(() => {
  for (const t of ['stock_movements', 'credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'services', 'audit_logs', 'sequences', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id, nif) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST', '${TENANT}', 'TODO')`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES (?, 'admin_1228', 'hash', 'Admin 1228', 'admin@1228.test', 'admin', 1, ?)`).run(ADMIN, TENANT);
  vi.mocked(authApi.getSession).mockResolvedValue({ userId: ADMIN, name: 'Admin 1228', role: 'admin', tenantId: TENANT } as never);
});

describe('Utilisateurs', () => {
  const newUser = (over = {}) => ({ name: 'Opérateur test', email: 'op@1228.test', username: 'op_1228', role: 'user', password: 'Motdepasse1', phone: '077 12 34 56', is_active: true, ...over }) as never;

  it('désactiver un compte garde son téléphone, réinitialiser son mot de passe suffit', async () => {
    const { id } = await ok(createUser(newUser()));
    await ok(updateUser(id, { is_active: false } as never));
    expect(user(id)).toMatchObject({ is_active: 0, phone: '077 12 34 56', name: 'Opérateur test' });
    await ok(updateUser(id, { password: 'Nouveau123' } as never));
    expect(await bcrypt.compare('Nouveau123', user(id).password)).toBe(true);
    expect(user(id).force_password_change).toBe(1);
  });

  it('changer son propre mot de passe n’impose pas de le changer encore', async () => {
    await ok(updateUser(ADMIN, { password: 'Nouveau123' } as never));
    expect(user(ADMIN).force_password_change).toBe(0);
  });

  it('recréer une adresse supprimée rouvre le même compte ; une adresse active reste refusée', async () => {
    const { id } = await ok(createUser(newUser()));
    expect((await call(createUser(newUser({ username: 'autre' })))).success).toBe(false);
    await ok(deleteUser(id));
    const again = await ok(createUser(newUser({ name: 'Nom corrigé' })));
    expect(again.id).toBe(id);
    expect(user(id)).toMatchObject({ name: 'Nom corrigé', is_active: 1, deletedAt: null });
  });
});

describe('Paramètres', () => {
  it('un ancien NIF atypique ne bloque pas le reste, un nouveau NIF invalide est refusé sur son champ', async () => {
    const form = { companyName: 'Nouveau nom', legalForm: 'SARL', nif: 'TODO', tvaRate: 18, tpsRate: 0, cssRate: 1, sessionTimeout: 30, invoicePrefix: 'FAC', quotePrefix: 'DEV', companyCode: 'TST' };
    await ok(updateSettings(form as never));
    const refused = await call(updateSettings({ ...form, companyName: 'Autre', nif: '00000000' } as never));
    expect(refused.success).toBe(false);
    expect(refused.details.nif[0]).toMatch(/NIF/);
    expect((db.prepare('SELECT companyName FROM settings WHERE id = 1').get() as any).companyName).toBe('Nouveau nom');
  });
});

describe('Livre des comptes', () => {
  it('les totaux portent sur les écritures affichées : type « Tout », recherche sans accent', async () => {
    const entry = (over: object) => ok(createLedgerEntryAction({ date: '2026-12-10', type: 'IN', category: 'Vente', description: 'Vente comptoir', amount: 1000, paymentMethod: 'Espèces', ...over } as never));
    await entry({});
    await entry({ type: 'OUT', category: 'Énergie', description: 'Électricité', amount: 300 });
    const all = await ok(getLedgerViewDataAction({ type: 'ALL' }));
    expect(all.summary).toMatchObject({ totalIn: 1000, totalOut: 300, netBalance: 700 });
    expect(all.facets.categories.sort()).toEqual(['Vente', 'Énergie'].sort());
    const search = await ok(getLedgerViewDataAction({ search: 'electricite' }));
    expect(search.entries).toHaveLength(1);
    expect(search.summary).toMatchObject({ totalIn: 0, totalOut: 300, countOut: 1 });
  });
});

describe('Services et stock', () => {
  const tracked = { name: 'Extincteur', unitPrice: 25_000, category: 'Sécurité', trackStock: 1, stockQuantity: 10, minStockAlert: 2 };

  it('modifier un service sans envoyer de quantité ne touche pas au stock', async () => {
    const { id } = await ok(createService(tracked as never));
    const { stockQuantity: _omitted, ...rest } = tracked;
    await ok(updateService(id, { ...rest, unitPrice: 30_000 } as never));
    expect(stock(id)).toBe(10);
  });

  describe('avoirs', () => {
    let serviceId = '';
    let invoice: { id: string; total: number };
    beforeEach(async () => {
      serviceId = (await ok(createService(tracked as never))).id;
      const clientId = (await ok(createClient({ name: 'Client fictif', phone: '+241 077 00 00 24' } as never))).id;
      invoice = await ok(createInvoice({ clientId, clientName: 'Client fictif', date: '2026-12-10', discount: 0, applyCss: false, applyTps: false, applyTva: false, items: [{ serviceId, description: 'Extincteur', quantity: 4, unitPrice: 25_000 }] } as never));
      expect(stock(serviceId)).toBe(6);
    });
    const note = (over = {}) => createCreditNote({ invoiceId: invoice.id, reason: 'Retour', items: [{ serviceId, description: 'Extincteur', quantity: 1, unitPrice: 25_000 }], ...over } as never);
    const status = () => (db.prepare('SELECT status FROM invoices WHERE id = ?').get(invoice.id) as { status: string }).status;

    it('un retour remet la marchandise en stock, une remise non ; supprimer l’avoir annule son effet', async () => {
      const { id } = await ok(note());
      expect(stock(serviceId)).toBe(7);
      await ok(note({ restock: false, reason: 'Remise' }));
      expect(stock(serviceId)).toBe(7);
      await ok(deleteCreditNote(id));
      expect(stock(serviceId)).toBe(6);
    });

    it('un avoir partiel laisse la facture à solder ; aucun remboursement n’est dû sans paiement', async () => {
      const { id } = await ok(note());
      expect(status()).toBe('PARTIALLY_PAID');
      const preview = await call(getCreditNoteRefundPreview(id));
      expect(preview.success).toBe(false);
      expect(preview.error).toMatch(/remboursement|soldé/i);
    });

    it('refuse un avoir supérieur à ce qui a été facturé', async () => {
      const res = await call(note({ items: [{ serviceId, description: 'Extincteur', quantity: 5, unitPrice: 25_000 }] }));
      expect(res.success).toBe(false);
      expect(stock(serviceId)).toBe(6);
    });
  });
});

describe('Journal d’audit', () => {
  it('se cherche avec les mots affichés à l’écran, « % » est un caractère comme un autre', async () => {
    const add = db.prepare(`INSERT INTO audit_logs (id, action, entityType, entityId, details, userId, userName, createdAt, tenant_id) VALUES (?, ?, ?, 'x', ?, ?, 'Admin 1228', '2026-12-10 23:30:00', ?)`);
    add.run('l1', 'LOGIN_SUCCESS', 'user', 'ok', ADMIN, TENANT);
    add.run('l2', 'CREATE', 'invoice', 'Nouvelle facture', ADMIN, TENANT);
    const search = async (q: string) => (await ok(getPaginatedAuditLogs(1, 50, q))).logs.map((l: { id: string }) => l.id).sort();
    expect(await search('connexion')).toEqual(['l1']);
    expect(await search('%')).toEqual([]);
    expect(await search('11/12/2026')).toEqual(['l1', 'l2']);
  });
});
