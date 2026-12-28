import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { CreditNoteService, CreditNoteServiceError } from '@/lib/services/CreditNoteService';
import { INVOICE_STATUS } from '@/lib/constants';
import { computeTotals } from '@/lib/math-logic';
import { createTestDatabase, cleanupTestDatabase, seedTestData, getTestDatabase } from '../helpers/db';
import crypto from 'crypto';
import db from '@/lib/db';

// Mock the global db module to redirect to test database
vi.mock('@/lib/db', async () => {
  const actualDb = await import('../helpers/db');
  return {
    default: actualDb.getTestDatabase(),
  };
});

// Lot L2 (ADR-0099, F5) : plus de repli sur l'organisation du premier administrateur ; le service reçoit,
// comme dans l'application, l'organisation des données de test.
const TEST_TENANT = '00000000-0000-4000-a000-000000000001';

describe('CreditNoteService Unit Tests', () => {
  let testDb: ReturnType<typeof createTestDatabase>;

  beforeEach(() => {
    testDb = createTestDatabase();
    seedTestData(testDb);
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanupTestDatabase();
    vi.restoreAllMocks();
  });

  it('should throw CreditNoteServiceError when creating a credit note for an already cancelled invoice', () => {
    const adminUserId = 'admin-user';
    const clientId = 'client-1';
    const invoiceId = 'inv-cancelled';

    // 1. Create a client
    testDb.prepare(`INSERT OR IGNORE INTO clients (id, name, email, created_by, tenant_id) VALUES (?, 'Test Client', 'client@test.com', ?, '00000000-0000-4000-a000-000000000001')`).run(clientId, adminUserId);

    // 2. Create an already CANCELLED invoice
    testDb.prepare(`
      INSERT INTO invoices (id, number, clientId, clientName, clientEmail, date, subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id)
      VALUES (?, 'FAC-CANCELLED', ?, 'Test Client', 'client@test.com', '2026-07-08', 1000, 0, 1000, 180, 0, 10, 1190, ?, ?, '00000000-0000-4000-a000-000000000001')
    `).run(invoiceId, clientId, INVOICE_STATUS.CANCELLED, adminUserId);

    // 3. Attempt to create a credit note
    expect(() => {
      CreditNoteService.createCreditNote({
        invoiceId: invoiceId,
        reason: 'Test cancellation',
        items: [
          {
            description: 'Item 1',
            quantity: 1,
            unitPrice: 1000,
          }
        ]
      }, adminUserId, TEST_TENANT);
    // Mission 09, lot 1 : message en français ; la garde est désormais insensible à la casse du statut.
    }).toThrowError(new CreditNoteServiceError('Cette facture est déjà annulée : aucun avoir ne peut y être émis.', 400));
  });

  it('should reject a credit note that exceeds cumulative invoice remaining total (D4)', () => {
    const adminUserId = 'admin-user';
    const clientId = 'client-cumul-1';
    const invoiceId = 'inv-cumul-1';

    testDb.prepare(`INSERT OR IGNORE INTO clients (id, name, email, created_by, tenant_id) VALUES (?, 'Client Cumul', 'cumul@test.com', ?, '00000000-0000-4000-a000-000000000001')`).run(clientId, adminUserId);

    const rates = { tvaRate: 18, tpsRate: 9.5, cssRate: 1 };
    const computedInv = computeTotals([{ quantity: 1, unitPrice: 10000 }], 0, rates);

    testDb.prepare(`
      INSERT INTO invoices (id, number, clientId, clientName, clientEmail, date, subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id)
      VALUES (?, 'FAC-CUMUL-01', ?, 'Client Cumul', 'cumul@test.com', '2026-07-08', ?, ?, ?, ?, ?, ?, ?, 'UNPAID', ?, '00000000-0000-4000-a000-000000000001')
    `).run(
      invoiceId, clientId,
      computedInv.subtotal, computedInv.discount, computedInv.taxBase,
      computedInv.tvaAmount, computedInv.tpsAmount, computedInv.cssAmount,
      computedInv.total, adminUserId
    );

    // Premier avoir partiel : 5 000 HT
    CreditNoteService.createCreditNote({
      invoiceId,
      reason: 'Premier avoir 50%',
      items: [{ description: 'Partiel 1', quantity: 1, unitPrice: 5000 }],
    }, adminUserId, TEST_TENANT);

    // Deuxième avoir trop élevé : 6 000 HT (5000 + 6000 > 10000 HT) -> doit être refusé !
    expect(() => {
      CreditNoteService.createCreditNote({
        invoiceId,
        reason: 'Avoir excédentaire',
        items: [{ description: 'Excédent', quantity: 1, unitPrice: 6000 }],
      }, adminUserId, TEST_TENANT);
    }).toThrowError(/dépasse le montant total/);
  });

  it('should support multiple partial credit notes and mark invoice CANCELLED once cumulative total is covered (D4)', async () => {
    const { updateInvoiceStatus } = await import('@/lib/api/invoice-logic');
    const adminUserId = 'admin-user';
    const clientId = 'client-cumul-2';
    const invoiceId = 'inv-cumul-2';

    testDb.prepare(`INSERT OR IGNORE INTO clients (id, name, email, created_by, tenant_id) VALUES (?, 'Client Cumul 2', 'cumul2@test.com', ?, '00000000-0000-4000-a000-000000000001')`).run(clientId, adminUserId);

    const rates = { tvaRate: 18, tpsRate: 9.5, cssRate: 1 };
    const cn1Comp = computeTotals([{ quantity: 1, unitPrice: 3000 }], 0, rates);
    const cn2Comp = computeTotals([{ quantity: 1, unitPrice: 3000 }], 0, rates);
    const cn3Comp = computeTotals([{ quantity: 1, unitPrice: 4000 }], 0, rates);
    const totalTtc = cn1Comp.total + cn2Comp.total + cn3Comp.total;
    // Montants cohérents entre eux : la facture portait des taxes calculées hors CSS avec un total qui l'incluait.
    const sum = (key: 'taxBase' | 'tvaAmount' | 'tpsAmount' | 'cssAmount') => cn1Comp[key] + cn2Comp[key] + cn3Comp[key];

    testDb.prepare(`
      INSERT INTO invoices (id, number, clientId, clientName, clientEmail, date, subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id)
      VALUES (?, 'FAC-CUMUL-02', ?, 'Client Cumul 2', 'cumul2@test.com', '2026-07-08', 10000, 0, ?, ?, ?, ?, ?, 'UNPAID', ?, '00000000-0000-4000-a000-000000000001')
    `).run(invoiceId, clientId, sum('taxBase'), sum('tvaAmount'), sum('tpsAmount'), sum('cssAmount'), totalTtc, adminUserId);

    // Avoir 1 : 3 000 HT
    const cn1 = CreditNoteService.createCreditNote({
      invoiceId,
      reason: 'Avoir partiel 1',
      items: [{ description: 'Ligne 1', quantity: 1, unitPrice: 3000 }],
    }, adminUserId, TEST_TENANT);
    expect(cn1.id).toBeDefined();

    // Avoir 2 : 3 000 HT
    const cn2 = CreditNoteService.createCreditNote({
      invoiceId,
      reason: 'Avoir partiel 2',
      items: [{ description: 'Ligne 2', quantity: 1, unitPrice: 3000 }],
    }, adminUserId, TEST_TENANT);
    expect(cn2.id).toBeDefined();

    // Facture non annulée, mais en partie couverte par les deux avoirs (ADR-0106) : elle restait « Non payée » jusqu'au
    // prochain règlement, alors que le même recalcul donne « Partiellement réglée » (voir la fin de ce test).
    const invMid = testDb.prepare('SELECT status FROM invoices WHERE id = ?').get(invoiceId) as { status: string };
    expect(invMid.status).toBe('PARTIALLY_PAID');

    // Avoir 3 complémentaire : 4 000 HT (Total cumulé = 100% de la facture)
    const cn3 = CreditNoteService.createCreditNote({
      invoiceId,
      reason: 'Avoir final solde',
      items: [{ description: 'Ligne 3', quantity: 1, unitPrice: 4000 }],
    }, adminUserId, TEST_TENANT);
    expect(cn3.id).toBeDefined();

    // Facture automatiquement passée à CANCELLED
    const invDone = testDb.prepare('SELECT status FROM invoices WHERE id = ?').get(invoiceId) as { status: string };
    expect(invDone.status).toBe(INVOICE_STATUS.CANCELLED);

    // Soft delete de cn3 : la facture doit être rouverte
    testDb.prepare("UPDATE credit_notes SET deletedAt = datetime('now') WHERE id = ?").run(cn3.id);
    const newStatus = updateInvoiceStatus(invoiceId);
    expect(newStatus).toBe('PARTIALLY_PAID');
    const invReopened = testDb.prepare('SELECT status FROM invoices WHERE id = ?').get(invoiceId) as { status: string };
    expect(invReopened.status).toBe('PARTIALLY_PAID');
  });
});
