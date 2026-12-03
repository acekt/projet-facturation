import db from '@/lib/db';
import crypto from 'crypto';
import { getNextNumber } from '@/lib/api/numbering';
import { DbQuote, DbQuoteItem, DbSettings, QuoteConvertResponse, QuoteDuplicateResponse } from '@/lib/types/api';
import { ROLES, QUOTE_STATUS, INVOICE_STATUS } from '@/lib/constants';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { resolveValidLocalUserId, resolveValidServiceId } from './InvoiceService';

export class QuoteServiceError extends Error {
  constructor(public message: string, public status: number) {
    super(message);
  }
}

const insertInvoiceStmt = db.prepare(`
  INSERT INTO invoices (
    id, number, quoteId, clientId, clientName, clientEmail, date, dueDate,
    subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, notes, subject, created_by, tenant_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertItemStmt = db.prepare(`
  INSERT INTO invoice_items (id, invoiceId, serviceId, description, quantity, unitPrice, total, tenant_id, updated_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const updateQuoteStatusStmt = db.prepare(`UPDATE quotes SET status = ? WHERE id = ?`);

const insertAuditLogStmt = db.prepare(`
  INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const selectQuoteItemsForDuplicateStmt = db.prepare(
  "SELECT * FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')"
);

const insertDuplicateQuoteStmt = db.prepare(`
  INSERT INTO quotes (
    id, number, clientId, clientName, clientEmail, date,
    subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total,
    notes, subject, validUntil, status, created_by, tenant_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

const insertDuplicateItemStmt = db.prepare(`
  INSERT INTO quote_items (id, quoteId, description, quantity, unitPrice, total, tenant_id)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`);

const insertDuplicateAuditStmt = db.prepare(`
  INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, tenant_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

const selectUserForDuplicateStmt = db.prepare(
  'SELECT name, username FROM users WHERE id = ?'
);

export const QuoteService = {
  convertToInvoice(quoteId: string, userId: string, role: string, tenantId?: string | null): QuoteConvertResponse {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    const quote = db.prepare(`SELECT * FROM quotes WHERE id = ?${tf.sql}`).get(quoteId, ...tf.params) as (DbQuote & { created_by?: string }) | undefined;

    if (!quote) {
      throw new QuoteServiceError('Quote not found', 404);
    }

    if (role !== ROLES.ADMIN && quote.created_by !== userId) {
      throw new QuoteServiceError('Forbidden: You can only convert your own quotes', 403);
    }

    if (quote.deletedAt !== null) {
      throw new QuoteServiceError('Cannot convert a deleted quote', 400);
    }

    if (quote.status === QUOTE_STATUS.CONVERTI) {
      throw new QuoteServiceError('Quote already converted', 400);
    }
    
    if (quote.validUntil && new Date() > new Date(quote.validUntil)) {
      throw new QuoteServiceError('Impossible de convertir : ce devis a expiré.', 400);
    }

    let items = db.prepare("SELECT * FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(quoteId) as DbQuoteItem[];
    if (items.length === 0) {
      items = db.prepare("SELECT * FROM quote_items WHERE quoteId = ?").all(quoteId) as DbQuoteItem[];
    }
    if (items.length === 0 && (Number(quote.subtotal) > 0 || Number(quote.total) > 0)) {
      const fallbackAmount = Math.round(Number(quote.subtotal) || Number(quote.taxBase) || Number(quote.total) || 0);
      const fallbackDesc = (quote.subject || "").trim() || `Prestation commerciale (${quote.number})`;
      const fallbackId = crypto.randomUUID();
      const targetTenant = quote.tenant_id || activeTenantId;
      db.prepare(`
        INSERT INTO quote_items (id, quoteId, description, quantity, unitPrice, total, tenant_id, updated_at)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?)
      `).run(fallbackId, quoteId, fallbackDesc, fallbackAmount, fallbackAmount, targetTenant, new Date().toISOString());
      items = db.prepare("SELECT * FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(quoteId) as DbQuoteItem[];
    }

    const settings = db.prepare('SELECT invoicePrefix, companyCode, mentionsLegales FROM settings WHERE id = 1').get() as (DbSettings & { mentionsLegales?: string | null }) | undefined;
    if (!settings) {
      throw new QuoteServiceError('Settings not found', 500);
    }

    const targetTenantId = quote.tenant_id || activeTenantId;

    // Contrôle préalable strict des stocks sur les équipements suivis avant conversion
    for (const item of items) {
      const svcId = resolveValidServiceId(db, item.serviceId);
      const svcRow = svcId
        ? (db.prepare('SELECT id, name, trackStock, stockQuantity FROM services WHERE id = ? AND deletedAt IS NULL').get(svcId) as { id: string; name: string; trackStock: number; stockQuantity: number } | undefined)
        : (db.prepare('SELECT id, name, trackStock, stockQuantity FROM services WHERE LOWER(name) = LOWER(?) AND deletedAt IS NULL LIMIT 1').get((item.description || '').trim()) as { id: string; name: string; trackStock: number; stockQuantity: number } | undefined);

      if (svcRow && Boolean(svcRow.trackStock)) {
        const available = Number(svcRow.stockQuantity ?? 0);
        const requested = Number(item.quantity ?? 0);
        if (requested > available) {
          throw new QuoteServiceError(
            `Conversion bloquée : stock insuffisant pour "${svcRow.name}" (demandé : ${requested}, disponible : ${available}).`,
            400
          );
        }
      }
    }

    const defaultInvoiceNotes =
      settings.mentionsLegales && !/proposition commerciale valable/i.test(settings.mentionsLegales)
        ? settings.mentionsLegales
        : "Paiement à 30 jours à compter de la date d'émission. Tout retard de paiement donnera lieu au versement de pénalités de retard selon la réglementation en vigueur.";

    const resolvedInvoiceNotes =
      !quote.notes || /proposition commerciale valable/i.test(quote.notes)
        ? defaultInvoiceNotes
        : quote.notes;

    const invoiceId = crypto.randomUUID();
    const todayDate = new Date();
    const dueDateObj = new Date(todayDate);
    dueDateObj.setDate(todayDate.getDate() + 30);
    const todayStr = todayDate.toISOString().split('T')[0];
    const dueDateStr = dueDateObj.toISOString().split('T')[0];

    const convert = db.transaction(() => {
      let userName = null;
      try {
          const u = db.prepare('SELECT name, username FROM users WHERE id = ?').get(userId) as { name?: string; username?: string } | undefined;
          if (u) {
              userName = u.name || u.username || null;
          }
      } catch (e) {}

      const number = getNextNumber('invoice');

      insertInvoiceStmt.run(
        invoiceId,
        number,
        quoteId,
        quote.clientId,
        quote.clientName,
        quote.clientEmail,
        todayStr,
        dueDateStr,
        Math.round(quote.subtotal),
        Math.round(quote.discount),
        Math.round(quote.taxBase),
        Math.round(quote.tvaAmount),
        Math.round(quote.tpsAmount || 0),
        Math.round(quote.cssAmount),
        Math.round(quote.total),
        INVOICE_STATUS.UNPAID,
        resolvedInvoiceNotes,
        quote.subject ?? null,
        resolveValidLocalUserId(db, userId) || userId,
        targetTenantId
      );

      const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;
      const nowIso = new Date().toISOString();
      const createdItems: Array<{
        id: string;
        invoiceId: string;
        serviceId: string | null;
        description: string;
        quantity: number;
        unitPrice: number;
        total: number;
      }> = [];

      for (const item of items) {
        const svcId = resolveValidServiceId(db, item.serviceId);
        const newItemId = crypto.randomUUID();
        const unitPrice = Math.round(Number(item.unitPrice) || 0);
        const lineTotal = Math.round(Number(item.total) || (Number(item.quantity) || 1) * unitPrice);

        insertItemStmt.run(
          newItemId,
          invoiceId,
          svcId,
          item.description,
          item.quantity,
          unitPrice,
          lineTotal,
          targetTenantId,
          nowIso
        );

        createdItems.push({
          id: newItemId,
          invoiceId,
          serviceId: svcId,
          description: item.description,
          quantity: Number(item.quantity) || 1,
          unitPrice,
          total: lineTotal,
        });

        if (svcId) {
          try {
            StockRepository.recordStockMovement({
              serviceId: svcId,
              type: 'INVOICE_DEDUCTION',
              quantity: item.quantity,
              referenceDoc: number,
            }, resolvedUserId, targetTenantId);
          } catch (e) {
            // Ignore if service does not track stock
          }
        }
      }

      updateQuoteStatusStmt.run(QUOTE_STATUS.CONVERTI, quoteId);

      const logDetails = `Devis converti en facture: ${number}`;
      insertAuditLogStmt.run(crypto.randomUUID(), userId, userName || userId, 'CREATE', 'invoice', invoiceId, logDetails, nowIso, targetTenantId);

      return {
        invoiceId,
        invoiceNumber: number,
        quoteId,
        items: createdItems,
      };
    });

    return convert();
  },

  duplicateQuote(quoteId: string, userId: string, role: string, tenantId?: string | null): QuoteDuplicateResponse {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    // 1. Récupérer le devis source (soft-delete exclu)
    const quote = db.prepare(`SELECT * FROM quotes WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(quoteId, ...tf.params) as
      | (DbQuote & { created_by?: string; tpsAmount?: number })
      | undefined;

    if (!quote) {
      throw new QuoteServiceError('Quote not found', 404);
    }

    // 2. RBAC Règle métier : SEUL un opérateur (role='user') peut dupliquer un devis.
    if (role !== ROLES.USER) {
      throw new QuoteServiceError('Unauthorized: Only Users can duplicate quotes', 403);
    }

    // 3a. Un opérateur ne peut dupliquer que ses propres devis
    if (quote.created_by !== userId) {
      throw new QuoteServiceError(
        'Forbidden: You can only duplicate your own quotes',
        403
      );
    }

    const items = selectQuoteItemsForDuplicateStmt.all(quoteId) as DbQuoteItem[];

    let userName: string | null = null;
    try {
      const u = selectUserForDuplicateStmt.get(userId) as
        | { name?: string; username?: string }
        | undefined;
      userName = u?.name || u?.username || null;
    } catch {
      // Non bloquant
    }

    const newId = crypto.randomUUID();
    const targetTenantId = quote.tenant_id || activeTenantId;

    const performDuplicate = db.transaction(() => {
      const number = getNextNumber('quote');

      insertDuplicateQuoteStmt.run(
        newId,
        number,
        quote.clientId,
        quote.clientName,
        quote.clientEmail,
        new Date().toISOString().split('T')[0],
        quote.subtotal,
        quote.discount,
        quote.taxBase,
        quote.tvaAmount,
        quote.tpsAmount ?? 0,
        quote.cssAmount,
        quote.total,
        quote.notes ?? null,
        quote.subject ?? null,
        quote.validUntil ?? null,
        QUOTE_STATUS.EN_ATTENTE,
        userId,
        targetTenantId
      );

      for (const item of items) {
        insertDuplicateItemStmt.run(
          crypto.randomUUID(),
          newId,
          item.description,
          item.quantity,
          item.unitPrice,
          item.total,
          targetTenantId
        );
      }

      insertDuplicateAuditStmt.run(
        crypto.randomUUID(),
        userId,
        userName,
        'CREATE',
        'quote',
        newId,
        `Devis dupliqué depuis ${quoteId} → nouveau numéro: ${number}`,
        targetTenantId
      );

      return { quoteId: newId, quoteNumber: number } satisfies QuoteDuplicateResponse;
    });

    return performDuplicate();
  }
};
