/**
 * E1 / E2 — autorisations des actions serveur et règle de propriété des documents (complément de l'ADR-0100).
 *  - E1 : les actions qui n'exigeaient qu'une session lisent désormais un droit de `lib/permissions.ts` ;
 *         un rôle vide, NULL, inconnu ou hérité (`operator`, `operateur`…) n'a aucun droit implicite.
 *  - E2 : la règle « administrateur, ou auteur » est appliquée dans les requêtes (dépôts, services) ; un rôle non
 *         reconnu ne lève plus le filtre de propriété ; un auteur absent n'est jamais rattaché à un autre compte.
 * Les actions sont appelées DIRECTEMENT (sans interface), avec une session simulée : c'est ce que reçoit le serveur
 * après relecture de l'utilisateur en base (lot L2). Base de test en mémoire, aucun appel réseau.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { Permissions, ownershipScope } from '@/lib/permissions';
import { buildOwnershipFilter } from '@/lib/api/ownership';
import { verifyDocumentOwnership } from '@/lib/api/permissions';
import { createClient, getClients, getClientById } from '@/app/actions/client.actions';
import { createInvoice, updateInvoice, getInvoices, getInvoiceById, deleteInvoice } from '@/app/actions/invoice.actions';
import { createQuote, getQuotes, getQuoteById, updateQuote, updateQuoteStatus, convertQuoteToInvoice } from '@/app/actions/quote.actions';
import { getServices } from '@/app/actions/service.actions';
import { getPayments, getClientPaymentHistory, getInvoicePaymentHistory } from '@/app/actions/payment.actions';
import { getLedgerEntriesAction, getLedgerSummaryAction, getLedgerViewDataAction } from '@/app/actions/ledger.actions';
import { getStockCatalog, getLowStockAlerts } from '@/app/actions/stock.actions';
import { getCustomSelectOptionsAction } from '@/app/actions/custom-options.actions';
import { getDashboardMetrics, getInitialAppBootstrap } from '@/app/actions/dashboard.actions';
import { logDocumentShareAction, sendDocumentEmailInAppAction } from '@/app/actions/share.actions';
import { runCloudSync } from '@/app/actions/sync.actions';
import { getCopilotStatusAction } from '@/app/actions/ai-copilot.actions';
import { InvoiceRepository } from '@/lib/repositories/InvoiceRepository';
import { QuoteRepository } from '@/lib/repositories/QuoteRepository';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/cloud/cloudSyncPreference', () => ({ isCloudSyncEnabled: () => true }));
const syncSpy = vi.hoisted(() => vi.fn());
vi.mock('@/lib/sync/CloudSyncService', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/sync/CloudSyncService')>()),
  syncWithCloud: syncSpy,
}));

const TENANT = 'tenant-e1-e2';
type S = { userId: string; name: string; role: unknown; tenantId: string };
const ADMIN: S = { userId: 'admin-e12', name: 'Admin', role: 'admin', tenantId: TENANT };
const OP1: S = { userId: 'op1-e12', name: 'Opérateur Un', role: 'user', tenantId: TENANT };
const OP2: S = { userId: 'op2-e12', name: 'Opérateur Deux', role: 'user', tenantId: TENANT };
/** Rôles non reconnus, portés par le compte AUTEUR des documents (OP1) : même auteur, aucun droit. */
const UNRECOGNIZED: unknown[] = ['', null, undefined, 'operator', 'operateur', 'comptable', 'super_admin', 'ADMIN', ' user'];
const as = (role: unknown, base: S = OP1): S => ({ ...base, role });
const actAs = (s: S | null) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const line = [{ description: 'Prestation', quantity: 1, unitPrice: 10_000 }];
let clientId = '';

async function facture(by: S, status?: string) {
  actAs(by);
  const r = await createInvoice({ clientId, clientName: 'Client E12 (fictif)', date: '2026-12-05', discount: 0, items: line, ...(status ? { status } : {}) } as Parameters<typeof createInvoice>[0]);
  expect(r.success, (r as { error?: string }).error).toBe(true);
  return (r as { data: { id: string } }).data;
}
async function devis(by: S) {
  actAs(by);
  const r = await createQuote({ clientId, clientName: 'Client E12 (fictif)', date: '2026-12-05', validUntil: '2026-12-31', discount: 0, items: line } as Parameters<typeof createQuote>[0]);
  expect(r.success, (r as { error?: string }).error).toBe(true);
  return (r as { data: { id: string } }).data;
}
const quoteRow = (id: string) => db.prepare('SELECT status, deletedAt, created_by FROM quotes WHERE id = ?').get(id) as { status: string; deletedAt: string | null; created_by: string };
const invoiceRow = (id: string) => db.prepare('SELECT notes, deletedAt, status, created_by FROM invoices WHERE id = ?').get(id) as { notes: string | null; deletedAt: string | null; status: string; created_by: string };

beforeEach(async () => {
  syncSpy.mockReset();
  syncSpy.mockResolvedValue({ status: 'ok', tenantId: TENANT, pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] });
  for (const t of ['credit_note_items', 'credit_notes', 'payments', 'ledger_entries', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'audit_logs', 'sequences', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-e12', 'admin_e12', 'hash', 'Admin', 'admin@e12.test', 'admin', 1, '${TENANT}'),
    ('op1-e12', 'op1_e12', 'hash', 'Opérateur Un', 'op1@e12.test', 'user', 1, '${TENANT}'),
    ('op2-e12', 'op2_e12', 'hash', 'Opérateur Deux', 'op2@e12.test', 'user', 1, '${TENANT}')`).run();
  actAs(ADMIN);
  const c = await createClient({ name: 'Client E12 (fictif)', phone: '+241 000 00 12' } as Parameters<typeof createClient>[0]);
  clientId = (c as { data: { id: string } }).data.id;
});

afterEach(() => {
  db.pragma('ignore_check_constraints = OFF');
});

// ── E1 : actions qui n'exigeaient qu'une session ────────────────────────────────────────────────────────────────
const READS: Array<[string, () => Promise<{ success: boolean }>]> = [
  ['getInvoices', () => getInvoices()],
  ['getQuotes', () => getQuotes()],
  ['getClients', () => getClients()],
  ['getServices', () => getServices()],
  ['getPayments', () => getPayments()],
  ['getLedgerEntriesAction', () => getLedgerEntriesAction({} as never)],
  ['getLedgerSummaryAction', () => getLedgerSummaryAction({} as never)],
  ['getLedgerViewDataAction', () => getLedgerViewDataAction({ month: '2026-12' } as never)],
  ['getStockCatalog', () => getStockCatalog()],
  ['getLowStockAlerts', () => getLowStockAlerts()],
  ['getDashboardMetrics', () => getDashboardMetrics('month')],
  ['getInitialAppBootstrap', () => getInitialAppBootstrap()],
];

describe('E1 — lectures métier : droit viewTeamDocuments', () => {
  it.each(READS)('%s : administrateur et opérateur autorisés', async (_n, run) => {
    for (const s of [ADMIN, OP1]) {
      actAs(s);
      const r = await run();
      expect(r.success, `${String(s.role)} : ${(r as { error?: string }).error}`).toBe(true);
    }
  });

  it.each(READS)('%s : refusé sans session et pour tout rôle non reconnu', async (_n, run) => {
    actAs(null);
    expect((await run()).success).toBe(false);
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await run()).success, `rôle ${JSON.stringify(role)}`).toBe(false);
    }
  });

  it('lectures par identifiant et historiques de paiement : rôle non reconnu refusé, opérateur autorisé', async () => {
    const inv = await facture(OP1);
    const q = await devis(OP1);
    const byId: Array<() => Promise<{ success: boolean }>> = [
      () => getInvoiceById(inv.id), () => getQuoteById(q.id), () => getClientById(clientId),
      () => getClientPaymentHistory(clientId), () => getInvoicePaymentHistory(inv.id),
    ];
    for (const run of byId) {
      actAs(OP2);
      expect((await run()).success).toBe(true);
      for (const role of UNRECOGNIZED) {
        actAs(as(role));
        expect((await run()).success, `rôle ${JSON.stringify(role)}`).toBe(false);
      }
    }
  });

  it('listes personnalisables : lecture refusée à un rôle non reconnu', async () => {
    actAs(OP1);
    expect((await getCustomSelectOptionsAction('payment_method')).success).toBe(true);
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await getCustomSelectOptionsAction('payment_method')).success).toBe(false);
    }
  });
});

describe('E1 — création de facture : droit createInvoice (action et service)', () => {
  it('un rôle non reconnu ne crée aucune facture', async () => {
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      const r = await createInvoice({ clientId, clientName: 'Client E12 (fictif)', date: '2026-12-05', discount: 0, items: line } as Parameters<typeof createInvoice>[0]);
      expect(r.success, `rôle ${JSON.stringify(role)}`).toBe(false);
    }
    expect((db.prepare('SELECT COUNT(*) AS n FROM invoices').get() as { n: number }).n).toBe(0);
  });

  it("l'auteur enregistré est celui de la session, jamais un auteur fourni par le client", async () => {
    actAs(OP1);
    const r = await createInvoice({ clientId, clientName: 'Client E12 (fictif)', date: '2026-12-05', discount: 0, items: line, created_by: ADMIN.userId, createdBy: ADMIN.userId, role: 'admin' } as never);
    expect(r.success).toBe(true);
    expect(invoiceRow((r as { data: { id: string } }).data.id).created_by).toBe(OP1.userId);
  });
});

describe('E1 — partage, envoi, synchronisation, Copilot', () => {
  it('journal de partage : opérateur autorisé, rôle non reconnu refusé sans écriture', async () => {
    actAs(OP1);
    expect((await logDocumentShareAction('WhatsApp', 'FAC-1', 'client')).success).toBe(true);
    const before = (db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'SHARE'").get() as { n: number }).n;
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await logDocumentShareAction('WhatsApp', 'FAC-1', 'client')).success).toBe(false);
    }
    expect((db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'SHARE'").get() as { n: number }).n).toBe(before);
  });

  it("envoi d'un document par e-mail : rôle non reconnu refusé avant toute lecture de la configuration SMTP", async () => {
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      const r = await sendDocumentEmailInAppAction({ to: 'client@exemple.test', subject: 'Facture', textBody: 'Bonjour', documentNumber: 'FAC-1' } as never);
      expect(r.success).toBe(false);
      expect((r as { error?: string }).error).toBe('Votre rôle ne permet pas cette action.');
    }
  });

  it('synchronisation : opérateur autorisé ; rôle non reconnu ou absence de session ne déclenche rien', async () => {
    actAs(null);
    expect((await runCloudSync('jeton', { force: true })).success).toBe(false);
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await runCloudSync('jeton', { force: true })).success, `rôle ${JSON.stringify(role)}`).toBe(false);
    }
    expect(syncSpy).not.toHaveBeenCalled();
    actAs(OP1);
    expect((await runCloudSync('jeton', { force: true })).success).toBe(true);
    expect(syncSpy).toHaveBeenCalledTimes(1);
  });

  it("Copilot : un ancien rôle en base n'est plus ramené à « opérateur »", async () => {
    // Base créée par une ancienne version (sans contrainte CHECK) : on lève la contrainte le temps de l'insertion.
    db.pragma('ignore_check_constraints = ON');
    db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
      ('legacy-op', 'legacy_op', 'hash', 'Ancien opérateur', 'legacy@e12.test', 'operator', 1, '${TENANT}'),
      ('legacy-fr', 'legacy_fr', 'hash', 'Ancien opérateur FR', 'legacyfr@e12.test', 'operateur', 1, '${TENANT}'),
      ('legacy-vide', 'legacy_vide', 'hash', 'Rôle vide', 'vide@e12.test', '', 1, '${TENANT}')`).run();
    db.pragma('ignore_check_constraints = OFF');
    for (const id of ['legacy-op', 'legacy-fr', 'legacy-vide']) {
      actAs({ userId: id, name: id, role: 'user', tenantId: TENANT }); // même si le cookie annonçait « user »
      expect((await getCopilotStatusAction()).success, id).toBe(false);
    }
    // M3 : Copilot réservé à l'administrateur jusqu'à la validation de BD-02 ; l'opérateur reconnu est refusé lui aussi.
    actAs(OP1);
    expect((await getCopilotStatusAction()).success).toBe(false);
    actAs(ADMIN);
    expect((await getCopilotStatusAction()).success).toBe(true);
  });
});

// ── E2 : règle de propriété ─────────────────────────────────────────────────────────────────────────────────────
describe('E2 — dépôts : un rôle non reconnu ne lève plus le filtre de propriété', () => {
  it('factures et devis : aucune ligne visible ni modifiable pour un rôle non reconnu, même auteur', async () => {
    const inv = await facture(OP1, 'draft');
    const q = await devis(OP1);
    for (const role of UNRECOGNIZED) {
      expect(InvoiceRepository.findById(inv.id, OP1.userId, role as string, TENANT), `rôle ${JSON.stringify(role)}`).toBeUndefined();
      expect(InvoiceRepository.cancel(inv.id, OP1.userId, role as string, TENANT).changes).toBe(0);
      expect(InvoiceRepository.softDelete(inv.id, OP1.userId, role as string, TENANT).changes).toBe(0);
      expect(QuoteRepository.findWithStatus(q.id, OP1.userId, role as string, TENANT)).toBeUndefined();
      expect(QuoteRepository.updateStatus(q.id, 'ENVOYE', OP1.userId, role as string, TENANT).changes).toBe(0);
      expect(QuoteRepository.softDelete(q.id, OP1.userId, role as string, TENANT).changes).toBe(0);
    }
    expect(invoiceRow(inv.id).deletedAt).toBeNull();
    expect(quoteRow(q.id).deletedAt).toBeNull();
    expect(quoteRow(q.id).status).toBe('EN_ATTENTE');
  });

  it("administrateur : toutes les lignes ; opérateur : les siennes ; identifiant absent : aucune", async () => {
    const inv = await facture(OP1, 'draft');
    expect(InvoiceRepository.findById(inv.id, ADMIN.userId, 'admin', TENANT)).toBeDefined();
    expect(InvoiceRepository.findById(inv.id, OP1.userId, 'user', TENANT)).toBeDefined();
    expect(InvoiceRepository.findById(inv.id, OP2.userId, 'user', TENANT)).toBeUndefined();
    expect(InvoiceRepository.findById(inv.id, '', 'user', TENANT)).toBeUndefined();
    // Lecture d'équipe explicite (ni utilisateur ni rôle) : consultation inchangée (ADR-0097).
    expect(InvoiceRepository.findById(inv.id, undefined, undefined, TENANT)).toBeDefined();
  });

  it('tableau de bord : opérateur limité à ses documents, rôle non reconnu à aucun', async () => {
    db.prepare(`INSERT INTO invoices (id, number, clientId, clientName, date, subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id)
      VALUES ('m-op1', 'FAC-M1', ?, 'Client', '2026-12-01', 1000, 0, 1000, 0, 0, 0, 1000, 'UNPAID', 'op1-e12', ?),
             ('m-op2', 'FAC-M2', ?, 'Client', '2026-12-01', 5000, 0, 5000, 0, 0, 0, 5000, 'UNPAID', 'op2-e12', ?)`).run(clientId, TENANT, clientId, TENANT);
    const pending = (userId: string, role: unknown) => MetricsRepository.getPendingRevenue(userId, role as string, '1=1', TENANT);
    expect(pending(ADMIN.userId, 'admin')).toBe(6000);
    expect(pending(OP1.userId, 'user')).toBe(1000);
    for (const role of UNRECOGNIZED) expect(pending(OP1.userId, role), `rôle ${JSON.stringify(role)}`).toBe(0);
    expect(MetricsRepository.getUserPerformance('admin', TENANT).length).toBeGreaterThan(0);
    for (const role of UNRECOGNIZED) expect(MetricsRepository.getUserPerformance(role as string, TENANT)).toEqual([]);
  });

  it('règle centrale : portée et filtre SQL', () => {
    expect(ownershipScope('admin', undefined)).toEqual({ kind: 'all' });
    expect(ownershipScope('user', 'u1')).toEqual({ kind: 'own', userId: 'u1' });
    for (const role of UNRECOGNIZED) expect(ownershipScope(role as string, 'u1')).toEqual({ kind: 'none' });
    expect(ownershipScope('user', '')).toEqual({ kind: 'none' });
    expect(buildOwnershipFilter('user', 'u1', 'i.created_by')).toEqual({ sql: ' AND i.created_by = ?', params: ['u1'] });
    expect(buildOwnershipFilter('operator', 'u1')).toEqual({ sql: ' AND 0', params: [] });
    expect(() => buildOwnershipFilter('user', 'u1', 'created_by; DROP TABLE users')).toThrow();
  });

  it('verifyDocumentOwnership suit la même règle (rôle hérité refusé même auteur)', () => {
    expect(verifyDocumentOwnership('u1', 'u1', 'user')).toBeNull();
    expect(verifyDocumentOwnership('u2', 'a1', 'admin')).toBeNull();
    for (const role of ['operator', 'operateur', '', 'comptable']) expect(verifyDocumentOwnership('u1', 'u1', role)?.status).toBe(403);
  });
});

describe('E2 — actions : administrateur, opérateur auteur, opérateur non auteur, rôle non reconnu', () => {
  const quotePayload = { clientId: '', clientName: 'Client E12 (fictif)', date: '2026-12-05', validUntil: '2026-12-31', discount: 0, items: line, notes: 'modifié' };

  it('modifier un brouillon de facture', async () => {
    const inv = await facture(OP1, 'draft');
    const payload = () => ({ clientId, clientName: 'Client E12 (fictif)', date: '2026-12-05', discount: 0, items: line, status: 'draft', notes: 'modifié' }) as Parameters<typeof updateInvoice>[1];
    actAs(OP2);
    expect((await updateInvoice(inv.id, payload())).success).toBe(false);
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await updateInvoice(inv.id, payload())).success, `rôle ${JSON.stringify(role)}`).toBe(false);
    }
    expect(invoiceRow(inv.id).notes).not.toBe('modifié');
    actAs(OP1);
    expect((await updateInvoice(inv.id, payload())).success).toBe(true);
    actAs(ADMIN);
    expect((await updateInvoice(inv.id, payload())).success).toBe(true);
    expect(invoiceRow(inv.id).created_by, "l'auteur ne change pas").toBe(OP1.userId);
  });

  it('modifier un devis, changer son statut, le convertir', async () => {
    const q = await devis(OP1);
    const upd = () => updateQuote(q.id, { ...quotePayload, clientId } as Parameters<typeof updateQuote>[1]);
    for (const s of [OP2, ...UNRECOGNIZED.map((r) => as(r))]) {
      actAs(s);
      expect((await upd()).success, `rôle ${JSON.stringify(s.role)}`).toBe(false);
      expect((await updateQuoteStatus(q.id, 'ENVOYE')).success).toBe(false);
      expect((await convertQuoteToInvoice(q.id)).success).toBe(false);
    }
    expect(quoteRow(q.id).status).toBe('EN_ATTENTE');
    actAs(OP1);
    expect((await upd()).success).toBe(true);
    expect((await updateQuoteStatus(q.id, 'ENVOYE')).success).toBe(true);
    actAs(ADMIN);
    expect((await convertQuoteToInvoice(q.id)).success).toBe(true);
  });

  it("supprimer un brouillon ne permet pas à l'opérateur de supprimer le devis d'origine (paramètre client)", async () => {
    const q = await devis(OP1);
    const inv = await facture(OP1, 'draft');
    db.prepare('UPDATE invoices SET quoteId = ? WHERE id = ?').run(q.id, inv.id);
    actAs(OP1);
    const r = await deleteInvoice(inv.id, true);
    expect(r.success).toBe(false);
    expect(quoteRow(q.id).deletedAt).toBeNull();
    expect(invoiceRow(inv.id).deletedAt).toBeNull();
    // Sans ce paramètre, l'auteur supprime bien son brouillon (règle inchangée).
    expect((await deleteInvoice(inv.id)).success).toBe(true);
    expect(quoteRow(q.id).deletedAt).toBeNull();
  });

  it('supprimer : rôle non reconnu refusé, même auteur du brouillon', async () => {
    const inv = await facture(OP1, 'draft');
    for (const role of UNRECOGNIZED) {
      actAs(as(role));
      expect((await deleteInvoice(inv.id)).success, `rôle ${JSON.stringify(role)}`).toBe(false);
    }
    expect(invoiceRow(inv.id).deletedAt).toBeNull();
  });

  it("document dont l'auteur n'existe plus localement (BD-10) : aucun opérateur ne s'en empare, l'administrateur agit sans réattribuer", async () => {
    const q = await devis(ADMIN);
    db.prepare("UPDATE quotes SET created_by = 'usr-auteur-absent' WHERE id = ?").run(q.id);
    for (const s of [OP1, OP2, ...UNRECOGNIZED.map((r) => as(r))]) {
      actAs(s);
      expect((await updateQuoteStatus(q.id, 'ENVOYE')).success, `${String(s.role)} ${s.userId}`).toBe(false);
    }
    actAs(ADMIN);
    expect((await updateQuoteStatus(q.id, 'ENVOYE')).success).toBe(true);
    expect(quoteRow(q.id).created_by).toBe('usr-auteur-absent');
  });
});

describe('Table des droits ajoutés par E1', () => {
  it.each(['editDraftInvoice', 'runCloudSync', 'useCopilot'] as const)('%s : aucun droit pour un rôle non reconnu', (name) => {
    for (const role of UNRECOGNIZED) {
      expect((Permissions[name] as (r: unknown, o: boolean) => boolean)(role, true)).toBe(false);
    }
  });
});
