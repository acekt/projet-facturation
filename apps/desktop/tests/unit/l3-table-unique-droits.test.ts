/**
 * Lots L3 / L4 (ADR-0100) : une seule table de droits (`lib/permissions.ts`), lue par le serveur et l'écran.
 *  - table exhaustive : chaque droit, pour chaque rôle (y compris rôles inconnus ou hérités, refusés) ;
 *  - listes personnalisables (BD-01) : écriture réservée à l'administrateur, groupes connus seulement ;
 *  - tableau de bord : plus de repli sur un autre utilisateur.
 * Vrai `getSession`, vrai cookie signé, base de test.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => {
  process.env.SESSION_SECRET = 'l3-table-unique-secret-0123456789abcdef-XYZ';
  const jar = new Map<string, string>();
  const cookieStore = {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => { jar.set(name, String(value)); },
    delete: (name: string) => { jar.delete(name); },
  };
  return { jar, cookieStore };
});

vi.mock('next/headers', () => ({
  cookies: async () => h.cookieStore,
  headers: async () => new Headers(),
}));

import db from '@/lib/db';
import { signSession } from '@/lib/api/auth';
import { Permissions } from '@/lib/permissions';
import {
  addCustomSelectOptionAction,
  removeCustomSelectOptionAction,
  getCustomSelectOptionsAction,
} from '@/app/actions/custom-options.actions';
import { getDashboardMetrics } from '@/app/actions/dashboard.actions';

const TENANT = 'tenant-l3-table-unique';

async function loginAs(userId: string, role: string) {
  const payload = { userId, name: userId, role, tenantId: TENANT, exp: Date.now() + 3_600_000 };
  h.jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
}

// ── Table attendue : A = administrateur seulement, S = toute l'équipe, O = administrateur ou auteur ──────────
const EXPECTED: Record<keyof typeof Permissions, 'A' | 'S' | 'O'> = {
  manageUsers: 'A',
  viewAuditLog: 'A',
  viewCompanySettings: 'S',
  manageCompanySettings: 'A',
  configureSmtp: 'A',
  manageCloudPreference: 'A',
  manageCustomOptions: 'A',
  viewTeamDocuments: 'S',
  manageClients: 'S',
  deleteClient: 'A',
  manageCatalog: 'A',
  recordStockMovement: 'S',
  createQuote: 'S',
  manageOwnQuote: 'O',
  deleteQuote: 'A',
  createInvoice: 'S',
  editDraftInvoice: 'O',
  deleteDraftInvoice: 'O',
  cancelIssuedInvoice: 'A',
  recordPayment: 'S',
  cancelPayment: 'A',
  issueCreditNote: 'O',
  deleteCreditNote: 'A',
  refundCreditNote: 'A',
  createLedgerEntry: 'S',
  deleteManualLedgerEntry: 'O',
  shareDocument: 'S',
  runCloudSync: 'S',
  manageSyncIssues: 'A',
  useCopilot: 'A',
  restoreBackup: 'A',
};

const call = (name: keyof typeof Permissions, role: unknown, isOwner: boolean) =>
  (Permissions[name] as (r: unknown, o: boolean) => boolean)(role, isOwner);

describe('L3 — table unique des droits', () => {
  it('la table attendue couvre exactement tous les droits déclarés', () => {
    expect(Object.keys(EXPECTED).sort()).toEqual(Object.keys(Permissions).sort());
  });

  it.each(Object.keys(EXPECTED) as Array<keyof typeof Permissions>)('%s : administrateur, opérateur, auteur', (name) => {
    const kind = EXPECTED[name];
    // L'administrateur a tous les droits, auteur ou non.
    expect(call(name, 'admin', false)).toBe(true);
    expect(call(name, 'admin', true)).toBe(true);
    // L'opérateur : selon la forme de la règle.
    expect(call(name, 'user', false)).toBe(kind === 'S');
    expect(call(name, 'user', true)).toBe(kind === 'S' || kind === 'O');
  });

  it.each(['operator', 'operateur', 'super_admin', 'superadmin', 'ADMIN', '', null, undefined])(
    'un rôle inconnu ou hérité (%s) n’a aucun droit, même auteur',
    (role) => {
      for (const name of Object.keys(EXPECTED) as Array<keyof typeof Permissions>) {
        expect(call(name, role, true), `${String(role)} / ${name}`).toBe(false);
      }
    }
  );
});

describe('L3 — listes personnalisables (BD-01)', () => {
  beforeEach(() => {
    h.jar.clear();
    db.prepare('DELETE FROM custom_select_options').run();
    db.prepare('DELETE FROM users').run();
    db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
      ('chef', 'chef', 'hash', 'Chef', 'chef@l3.test', 'admin', 1, '${TENANT}'),
      ('vendeur', 'vendeur', 'hash', 'Vendeur', 'vendeur@l3.test', 'user', 1, '${TENANT}')`).run();
  });

  it("l'administrateur ajoute puis retire une option d'une liste connue", async () => {
    await loginAs('chef', 'admin');
    const add = await addCustomSelectOptionAction({ groupKey: 'payment_method', value: 'Chèque certifié' });
    expect(add.success, String((add as { error?: string }).error)).toBe(true);
    const rm = await removeCustomSelectOptionAction({ groupKey: 'payment_method', value: 'Chèque certifié' });
    expect(rm.success, String((rm as { error?: string }).error)).toBe(true);
  });

  it("l'opérateur ne peut ni ajouter ni retirer une option, mais lit les listes", async () => {
    await loginAs('vendeur', 'user');
    const add = await addCustomSelectOptionAction({ groupKey: 'payment_method', value: 'Troc' });
    expect(add.success).toBe(false);
    const rm = await removeCustomSelectOptionAction({ groupKey: 'payment_method', value: 'Espèces' });
    expect(rm.success).toBe(false);
    const count = db.prepare('SELECT COUNT(*) AS n FROM custom_select_options').get() as { n: number };
    expect(count.n, "aucune ligne ne doit être écrite par l'opérateur").toBe(0);
    expect((await getCustomSelectOptionsAction('payment_method')).success).toBe(true);
  });

  it('une liste inconnue est refusée, même pour l’administrateur', async () => {
    await loginAs('chef', 'admin');
    const add = await addCustomSelectOptionAction({ groupKey: 'liste_inventee', value: 'X' });
    expect(add.success).toBe(false);
    expect((add as { error?: string }).error).toBe('Liste inconnue.');
  });

  it('les six listes utilisées par l’interface sont acceptées', async () => {
    await loginAs('chef', 'admin');
    for (const groupKey of ['payment_method', 'credit_note_reason', 'service_category', 'stock_unit', 'ledger_income_category', 'ledger_expense_category']) {
      const add = await addCustomSelectOptionAction({ groupKey, value: `Option ${groupKey}` });
      expect(add.success, `${groupKey} : ${String((add as { error?: string }).error)}`).toBe(true);
    }
  });
});

describe('L3 — tableau de bord sans repli (RB-07)', () => {
  beforeEach(() => {
    h.jar.clear();
    db.prepare('DELETE FROM users').run();
    db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
      ('chef', 'chef', 'hash', 'Chef', 'chef@l3.test', 'admin', 1, '${TENANT}')`).run();
  });

  it("une session d'un administrateur inexistant n'emprunte pas l'identité du premier administrateur", async () => {
    await loginAs('admin-fantome', 'admin');
    const res = await getDashboardMetrics('month');
    expect(res.success).toBe(false);
  });

  it("l'administrateur existant obtient ses indicateurs (contrôle positif)", async () => {
    await loginAs('chef', 'admin');
    const res = await getDashboardMetrics('month');
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
  });
});
