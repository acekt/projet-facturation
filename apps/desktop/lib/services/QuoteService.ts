import db from '@/lib/db';
import { isQuoteValidityExpired } from '@/lib/utils/quote-validity';
import crypto from 'crypto';
import { getNextNumber } from '@/lib/api/numbering';
import { DbQuote, DbQuoteItem, DbSettings, QuoteConvertResponse } from '@/lib/types/api';
import { QUOTE_STATUS, INVOICE_STATUS } from '@/lib/constants';
import { Permissions, isDocumentOwner } from '@/lib/permissions';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import {
  assertActiveClientForInvoice,
  assertInvoiceDateChronology,
  deductStockForItems,
  resolveValidLocalUserId,
  resolveValidServiceId,
  validateDocumentItemsAndStock,
} from './InvoiceService';
import { getLocalTodayIso } from '@/lib/utils';
import { defaultDueDate } from '@/lib/utils/payment-terms';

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

    // E2 : règle manageOwnQuote de lib/permissions.ts (administrateur, ou auteur du devis) ; rôle non reconnu refusé.
    if (!Permissions.manageOwnQuote(role, isDocumentOwner(quote.created_by, userId))) {
      throw new QuoteServiceError('Forbidden: You can only convert your own quotes', 403);
    }

    if (quote.deletedAt !== null) {
      throw new QuoteServiceError('Cannot convert a deleted quote', 400);
    }

    if (quote.status === QUOTE_STATUS.CONVERTI) {
      throw new QuoteServiceError('Quote already converted', 400);
    }

    // ADR-0106 : l'écran ne propose pas la conversion d'un devis refusé ; le serveur la refuse aussi.
    if (quote.status === QUOTE_STATUS.REFUSE) {
      throw new QuoteServiceError('Ce devis a été refusé par le client : il ne peut pas être converti en facture.', 400);
    }

    // Mission 09, lot 5 : un brouillon de devis n'est pas convertible (il doit d'abord être généré).
    if (String(quote.status || '').toLowerCase() === 'draft' || String(quote.status || '').toUpperCase() === 'BROUILLON') {
      throw new QuoteServiceError("Ce devis est un brouillon : générez-le avant de le convertir en facture.", 400);
    }
    
    if (isQuoteValidityExpired(quote.validUntil)) {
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

    // Mission 09, lot 2 (C3) : la conversion applique EXACTEMENT les contrôles de l'éditeur de facture
    // (InvoiceService) : client actif, doublons de lignes, stock suffisant des articles suivis, dans l'organisation.
    assertActiveClientForInvoice(quote.clientId, buildTenantFilter(targetTenantId));
    validateDocumentItemsAndStock(
      items.map((it) => ({ serviceId: it.serviceId, description: it.description, quantity: Number(it.quantity) || 1 })),
      false,
      targetTenantId
    );

    const defaultInvoiceNotes =
      settings.mentionsLegales && !/proposition commerciale valable/i.test(settings.mentionsLegales)
        ? settings.mentionsLegales
        : "Paiement à 30 jours à compter de la date d'émission. Tout retard de paiement donnera lieu au versement de pénalités de retard selon la réglementation en vigueur.";

    const resolvedInvoiceNotes =
      !quote.notes || /proposition commerciale valable/i.test(quote.notes)
        ? defaultInvoiceNotes
        : quote.notes;

    const invoiceId = crypto.randomUUID();
    // Date locale (Libreville), et non UTC : entre minuit et 01:00, l'UTC donnait la veille.
    const todayStr = getLocalTodayIso();
    // Mission 09, lot 3 : même garde chronologique que les autres chemins d'émission.
    assertInvoiceDateChronology(todayStr, targetTenantId ?? null);
    const dueDateStr = defaultDueDate(todayStr, settings.mentionsLegales);

    const convert = db.transaction(() => {
      let userName = null;
      try {
          const u = db.prepare('SELECT name, username FROM users WHERE id = ?').get(userId) as { name?: string; username?: string } | undefined;
          if (u) {
              userName = u.name || u.username || null;
          }
      } catch (e) {}

      const number = getNextNumber('invoice', todayStr);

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

      }

      // Déduction du stock par la même fonction que l'éditeur : les prestations non suivies sont ignorées,
      // une vraie erreur de stock annule toute la conversion (plus de « catch » qui l'avalait).
      deductStockForItems(
        createdItems.map((it) => ({ serviceId: it.serviceId, quantity: it.quantity })),
        number,
        resolvedUserId,
        targetTenantId
      );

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
  }
  // Lot L4 (ADR-0100, BD-07) : duplicateQuote supprimé (aucun appelant, aucune action, aucun écran).
};
