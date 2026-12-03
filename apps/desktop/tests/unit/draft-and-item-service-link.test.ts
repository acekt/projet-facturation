import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { createTestDatabase, cleanupTestDatabase, seedTestData } from '../helpers/db';

const TENANT_ID = '00000000-0000-4000-a000-000000000001';

let activeTestDb: Database.Database;

vi.mock('@/lib/db', async () => {
  const actualDb = await import('../helpers/db');
  return {
    get default() {
      return actualDb.getTestDatabase();
    },
  };
});

const getSessionMock = vi.fn();
vi.mock('@/lib/api/auth', () => ({
  getSession: (...args: any[]) => getSessionMock(...args),
}));

vi.mock('@/lib/api/license', () => ({
  assertLicenseAllowsCreation: vi.fn(),
  LicenseRestrictedError: class extends Error {},
}));

import { QuoteRepository } from '@/lib/repositories/QuoteRepository';
import { InvoiceRepository } from '@/lib/repositories/InvoiceRepository';
import { InvoiceService, InvoiceServiceError } from '@/lib/services/InvoiceService';
import { createQuote, getQuoteById, updateQuote } from '@/app/actions/quote.actions';
import { createInvoice, getInvoiceById, updateInvoice } from '@/app/actions/invoice.actions';

describe('Conservation serviceId, Brouillons Factures & Mise à jour Devis', () => {
  let adminUserId: string;

  beforeEach(() => {
    activeTestDb = createTestDatabase();
    seedTestData(activeTestDb);
    const adminRow = activeTestDb.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: string };
    adminUserId = adminRow.id;

    activeTestDb
      .prepare(
        `INSERT OR IGNORE INTO services (id, name, category, description, unitPrice, trackStock, stockQuantity, minStockAlert, unit, created_by, tenant_id)
         VALUES ('srv-cat-1', 'Audit Réseau', 'Conseil & Expertise', 'Audit complet', 150000, 1, 20, 5, 'Forfait', ?, ?)`
      )
      .run(adminUserId, TENANT_ID);

    getSessionMock.mockResolvedValue({
      userId: adminUserId,
      role: 'admin',
      username: 'admin',
      name: 'Admin User',
      tenantId: TENANT_ID,
      expiresAt: Date.now() + 3600000,
    });
  });

  afterEach(() => {
    activeTestDb.prepare('DELETE FROM stock_movements').run();
    cleanupTestDatabase();
    vi.restoreAllMocks();
  });

  it('préserve serviceId lors de la création, lecture (Repository + getQuoteById) et modification d’un devis', async () => {
    const createRes = await createQuote({
      clientId: 'client-1',
      clientName: 'Test Client',
      clientEmail: 'client@test.com',
      date: '2026-11-10',
      validUntil: '2026-12-10',
      subject: 'Mission Audit',
      notes: 'Notes initiales',
      discount: 5000,
      applyCss: true,
      applyTps: false,
      applyTva: true,
      items: [
        {
          serviceId: 'srv-cat-1',
          description: 'Audit Réseau',
          quantity: 2,
          unitPrice: 150000,
        },
      ],
    });

    expect(createRes.success).toBe(true);
    const quoteId = createRes.data!.id;

    const repoRows = QuoteRepository.findAll(adminUserId, 'admin', TENANT_ID);
    const repoRow = repoRows.find((q) => q.id === quoteId);
    expect(repoRow).toBeDefined();
    const parsedRepoItems = JSON.parse(repoRow!.items);
    expect(parsedRepoItems).toHaveLength(1);
    expect(parsedRepoItems[0].serviceId).toBe('srv-cat-1');

    const fetchedBefore = await getQuoteById(quoteId);
    expect(fetchedBefore.success).toBe(true);
    expect(fetchedBefore.data!.items[0].serviceId).toBe('srv-cat-1');
    const existingItemId = fetchedBefore.data!.items[0].id;

    // Mise à jour avec modification de ligne existante + ajout d'une ligne personnalisée avec serviceId inconnu/timestamp
    const updateRes = await updateQuote(quoteId, {
      clientId: 'client-1',
      clientName: 'Test Client',
      clientEmail: 'client@test.com',
      date: '2026-11-11',
      validUntil: '2026-12-20',
      subject: 'Mission Audit Modifiée',
      notes: 'Notes modifiées',
      discount: 10000,
      applyCss: true,
      applyTps: false,
      applyTva: true,
      items: [
        {
          id: existingItemId,
          serviceId: 'srv-cat-1',
          description: 'Audit Réseau Avancé',
          quantity: 3,
          unitPrice: 150000,
        },
        {
          id: '1', // ID temporaire UI qui ne doit pas provoquer de collision UNIQUE PK
          serviceId: '1799999999999', // Timestamp custom inexistant -> doit être résolu en null sans erreur FK
          description: 'Frais de déplacement',
          quantity: 1,
          unitPrice: 25000,
        },
      ],
    });

    expect(updateRes.success).toBe(true);

    const fetchedAfter = await getQuoteById(quoteId);
    expect(fetchedAfter.success).toBe(true);
    expect(fetchedAfter.data!.subject).toBe('Mission Audit Modifiée');
    expect(fetchedAfter.data!.discount).toBe(10000);
    expect(fetchedAfter.data!.items).toHaveLength(2);
    expect(fetchedAfter.data!.items[0].serviceId).toBe('srv-cat-1');
    expect(fetchedAfter.data!.items[0].description).toBe('Audit Réseau Avancé');
    expect(fetchedAfter.data!.items[1].serviceId).toBeUndefined();
    expect(fetchedAfter.data!.items[1].description).toBe('Frais de déplacement');
  });

  it('crée une facture brouillon via createInvoice (status: draft conservé), la modifie puis la valide avec déduction de stock', async () => {
    const createRes = await createInvoice({
      clientId: 'client-1',
      clientName: 'Test Client',
      clientEmail: 'client@test.com',
      date: '2026-11-10',
      dueDate: '2026-12-10',
      subject: 'Brouillon initial',
      notes: 'Brouillon notes',
      discount: 0,
      status: 'draft',
      applyCss: true,
      applyTps: false,
      applyTva: true,
      items: [
        {
          serviceId: 'srv-cat-1',
          description: 'Audit Réseau',
          quantity: 2,
          unitPrice: 150000,
        },
      ],
    });

    expect(createRes.success).toBe(true);
    const invoiceId = createRes.data!.id;

    // Le brouillon ne doit pas encore débiter le stock (reste à 20)
    const stockAfterDraft = activeTestDb.prepare('SELECT stockQuantity FROM services WHERE id = ?').get('srv-cat-1') as { stockQuantity: number };
    expect(stockAfterDraft.stockQuantity).toBe(20);

    // Lecture Repository & Action inclut bien serviceId et le statut draft
    const repoRow = InvoiceRepository.findAll(adminUserId, 'admin', TENANT_ID).find((i) => i.id === invoiceId);
    expect(repoRow?.status).toBe('draft');
    const parsedRepoItems = JSON.parse(repoRow!.items);
    expect(parsedRepoItems[0].serviceId).toBe('srv-cat-1');

    const fetchedDraft = await getInvoiceById(invoiceId);
    expect(fetchedDraft.success).toBe(true);
    expect(fetchedDraft.data!.status).toBe('draft');
    expect(fetchedDraft.data!.items[0].serviceId).toBe('srv-cat-1');

    // Mise à jour en conservant le statut brouillon
    const updateDraftRes = await updateInvoice(invoiceId, {
      clientId: 'client-1',
      clientName: 'Test Client',
      clientEmail: 'client@test.com',
      date: '2026-11-11',
      dueDate: '2026-12-15',
      subject: 'Brouillon mis à jour',
      notes: 'Notes maj',
      discount: 5000,
      status: 'draft',
      applyCss: true,
      applyTps: false,
      applyTva: false,
      items: [
        {
          id: fetchedDraft.data!.items[0].id,
          serviceId: 'srv-cat-1',
          description: 'Audit Réseau',
          quantity: 4,
          unitPrice: 150000,
        },
      ],
    });

    expect(updateDraftRes.success).toBe(true);
    expect(updateDraftRes.data!.status).toBe('draft');
    expect(updateDraftRes.data!.subject).toBe('Brouillon mis à jour');
    expect(updateDraftRes.data!.items[0].quantity).toBe(4);
    expect(updateDraftRes.data!.tvaAmount).toBe(0);

    const stockStillIntact = activeTestDb.prepare('SELECT stockQuantity FROM services WHERE id = ?').get('srv-cat-1') as { stockQuantity: number };
    expect(stockStillIntact.stockQuantity).toBe(20);

    // Validation du brouillon -> passe UNPAID et déduit le stock (20 - 4 = 16)
    const finalizeRes = await updateInvoice(invoiceId, {
      clientId: 'client-1',
      clientName: 'Test Client',
      clientEmail: 'client@test.com',
      date: '2026-11-11',
      dueDate: '2026-12-15',
      subject: 'Facture validée',
      notes: 'Notes finales',
      discount: 5000,
      status: 'UNPAID',
      applyCss: true,
      applyTps: false,
      applyTva: true,
      items: [
        {
          id: updateDraftRes.data!.items[0].id,
          serviceId: 'srv-cat-1',
          description: 'Audit Réseau',
          quantity: 4,
          unitPrice: 150000,
        },
      ],
    });

    expect(finalizeRes.success).toBe(true);
    expect(finalizeRes.data!.status).toBe('UNPAID');

    const stockDeducted = activeTestDb.prepare('SELECT stockQuantity FROM services WHERE id = ?').get('srv-cat-1') as { stockQuantity: number };
    expect(stockDeducted.stockQuantity).toBe(16);

    // Une facture déjà validée reste strictement immuable (OHADA)
    expect(() =>
      InvoiceService.updateDraftInvoice(
        invoiceId,
        {
          clientId: 'client-1',
          clientName: 'Test Client',
          date: '2026-11-11',
          discount: 0,
          items: [{ description: 'Tentative altération', quantity: 1, unitPrice: 1000 }],
        },
        adminUserId,
        'admin',
        TENANT_ID
      )
    ).toThrow(InvoiceServiceError);

    const blockedActionRes = await updateInvoice(invoiceId, {
      clientId: 'client-1',
      clientName: 'Test Client',
      date: '2026-11-11',
      discount: 0,
      items: [{ description: 'Tentative altération', quantity: 1, unitPrice: 1000 }],
    });
    expect(blockedActionRes.success).toBe(false);
    expect(blockedActionRes.error).toContain('strictement immuable');
  });
});
