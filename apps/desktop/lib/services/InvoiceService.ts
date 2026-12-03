import db from '@/lib/db';
import crypto from 'crypto';
import { getNextNumber } from '@/lib/api/numbering';
import { DbClient } from '@/lib/types/api';
import { ROLES, QUOTE_STATUS, INVOICE_STATUS } from '@/lib/constants';
import { getTaxRates } from '@/lib/api/invoice-logic';
import { computeTotals } from '@/lib/math-logic';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { InvoiceRepository } from '@/lib/repositories/InvoiceRepository';

export class InvoiceServiceError extends Error {
  constructor(public message: string, public status: number) {
    super(message);
  }
}

export function resolveValidLocalUserId(dbInstance: any, userId?: string | null): string | null {
  if (!userId) return null;
  const exists = dbInstance.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  if (exists) return userId;
  const fallbackAdmin = dbInstance.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get() as { id: string } | undefined;
  return fallbackAdmin?.id ?? null;
}

export function resolveValidServiceId(dbInstance: any, rawServiceId?: string | null): string | null {
  if (!rawServiceId || typeof rawServiceId !== 'string' || rawServiceId.trim() === '') {
    return null;
  }
  const cleanId = rawServiceId.trim();
  const exists = dbInstance.prepare('SELECT id FROM services WHERE id = ?').get(cleanId);
  return exists ? cleanId : null;
}

const isDraftStatus = (status?: string | null): boolean =>
  status === 'DRAFT' || status === 'BROUILLON' || status === 'draft';

const assertActiveClientForInvoice = (clientId: string, tf: { sql: string; params: any[] }): void => {
  const client = db
    .prepare(`SELECT id, status FROM clients WHERE id = ? AND deletedAt IS NULL${tf.sql}`)
    .get(clientId, ...tf.params) as DbClient | undefined;
  if (!client) {
    throw new InvoiceServiceError('Client introuvable ou supprimé. Impossible de créer une facture pour ce client.', 400);
  }

  if (client.status === 'inactive' || client.status === 'Inactif' || (client as any).isActive === false) {
    throw new InvoiceServiceError("Ce client est actuellement inactif. Veuillez le réactiver dans la fiche Clients avant d'émettre un document.", 400);
  }
};

const resolveInvoiceTotals = (data: any) => {
  const baseRates = getTaxRates();
  const rates = {
    cssRate: data.applyCss === false ? 0 : (data.applyCss === true ? (baseRates.cssRate || 1) : baseRates.cssRate),
    tpsRate: data.applyTps === false ? 0 : (data.applyTps === true ? (baseRates.tpsRate || 9.5) : baseRates.tpsRate),
    tvaRate: data.applyTva === false ? 0 : (data.applyTva === true ? (baseRates.tvaRate || 18) : baseRates.tvaRate),
  };
  return computeTotals(data.items, data.discount, rates);
};

const computeDefaultDueDate = (date?: string | null, dueDate?: string | null): string => {
  if (dueDate && typeof dueDate === 'string' && dueDate.trim() !== '') {
    return dueDate.trim();
  }
  const d = date ? new Date(date) : new Date();
  d.setDate(d.getDate() + 30);
  return d.toISOString().split('T')[0];
};

export function validateDocumentItemsAndStock(
  items: Array<{ serviceId?: string | null; description?: string; quantity: number }>,
  isDraft: boolean,
  activeTenantId?: string | null
): void {
  if (!Array.isArray(items) || items.length === 0) return;

  const seenServiceIds = new Map<string, number>();
  const seenDescriptions = new Map<string, number>();

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const lineNum = i + 1;
    const rawSvcId = item.serviceId ? String(item.serviceId).trim() : null;
    const normDesc = item.description ? item.description.trim().toLowerCase() : "";

    if (rawSvcId) {
      if (seenServiceIds.has(rawSvcId)) {
        throw new InvoiceServiceError(
          `Un même service ne peut pas être ajouté plusieurs fois sur le document (Ligne ${lineNum} fait doublon avec Ligne ${seenServiceIds.get(rawSvcId)}). Veuillez regrouper la quantité sur une seule ligne.`,
          400
        );
      }
      seenServiceIds.set(rawSvcId, lineNum);
    } else if (normDesc) {
      if (seenDescriptions.has(normDesc)) {
        throw new InvoiceServiceError(
          `La prestation « ${item.description} » figure déjà sur la Ligne ${seenDescriptions.get(normDesc)}. Veuillez regrouper la quantité sur une seule ligne.`,
          400
        );
      }
      seenDescriptions.set(normDesc, lineNum);
    }
  }

  if (!isDraft) {
    const qtyByServiceId = new Map<string, number>();
    for (const item of items) {
      const svcId = resolveValidServiceId(db, item.serviceId || null);
      if (svcId) {
        qtyByServiceId.set(svcId, (qtyByServiceId.get(svcId) || 0) + (Number(item.quantity) || 0));
      }
    }

    for (const [svcId, totalQty] of qtyByServiceId.entries()) {
      const tf = buildTenantFilter(activeTenantId);
      const service = db.prepare(`SELECT name, stockItemName, stockQuantity, trackStock FROM services WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(svcId, ...tf.params) as { name: string; stockItemName?: string | null; stockQuantity: number; trackStock: number } | undefined;
      if (service && service.trackStock === 1) {
        const available = Number(service.stockQuantity) || 0;
        if (totalQty > available) {
          const itemLabel = service.stockItemName || service.name;
          throw new InvoiceServiceError(
            `Stock insuffisant pour « ${itemLabel} » : quantité totale demandée (${totalQty}) > stock disponible (${available}). Validation impossible.`,
            400
          );
        }
      }
    }
  }
}

const deductStockForItems = (
  items: Array<{ serviceId?: string | null; quantity: number }>,
  invoiceNumber: string,
  resolvedUserId: string,
  activeTenantId?: string | null
): void => {
  for (const item of items) {
    const svcId = resolveValidServiceId(db, item.serviceId || null);
    if (!svcId) continue;
    StockRepository.recordStockMovement({
      serviceId: svcId,
      type: 'INVOICE_DEDUCTION',
      quantity: item.quantity,
      referenceDoc: invoiceNumber,
    }, resolvedUserId, activeTenantId ?? undefined);
  }
};

export const InvoiceService = {
  createInvoice(data: any, userId: string, role: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    assertActiveClientForInvoice(data.clientId, tf);

    let quoteSubject: string | null = null;
    if (data.quoteId) {
      const quote = db
        .prepare(`SELECT status, deletedAt, created_by, validUntil, subject FROM quotes WHERE id = ?${tf.sql}`)
        .get(data.quoteId, ...tf.params) as { status: string; deletedAt: string | null; created_by?: string; validUntil?: string; subject?: string } | undefined;

      if (!quote) {
        throw new InvoiceServiceError('Devis introuvable.', 400);
      }
      if (role !== ROLES.ADMIN && quote.created_by !== userId) {
        throw new InvoiceServiceError('Forbidden: You can only invoice your own quotes', 403);
      }
      if (quote.deletedAt !== null) {
        throw new InvoiceServiceError('Le devis associé a été supprimé.', 400);
      }
      if (quote.status === QUOTE_STATUS.CONVERTI) {
        throw new InvoiceServiceError('Ce devis a déjà été converti en facture.', 400);
      }
      if (quote.validUntil && new Date() > new Date(quote.validUntil)) {
        throw new InvoiceServiceError('Impossible de convertir : ce devis a expiré.', 400);
      }
      quoteSubject = quote.subject ?? null;
    }

    const draft = isDraftStatus(data.status);
    validateDocumentItemsAndStock(data.items, draft, activeTenantId);

    const computed = resolveInvoiceTotals(data);
    const id = crypto.randomUUID();
    const dueDate = computeDefaultDueDate(data.date, data.dueDate);

    const insertInvoice = db.transaction(() => {
      const number = getNextNumber('invoice');
      const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;

      db.prepare(`
        INSERT INTO invoices (
          id, number, quoteId, clientId, clientName, clientEmail, date, dueDate,
          subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, notes, subject, created_by, tenant_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        number,
        data.quoteId ?? null,
        data.clientId,
        data.clientName,
        data.clientEmail && typeof data.clientEmail === 'string' && data.clientEmail.trim() !== '' ? data.clientEmail.trim() : null,
        data.date || new Date().toISOString().split('T')[0],
        dueDate,
        computed.subtotal,
        computed.discount,
        computed.taxBase,
        computed.tvaAmount,
        computed.tpsAmount,
        computed.cssAmount,
        computed.total,
        draft ? INVOICE_STATUS.DRAFT : INVOICE_STATUS.UNPAID,
        data.notes ?? null,
        data.subject ?? quoteSubject,
        resolvedUserId,
        activeTenantId
      );

      const insertItem = db.prepare(`
        INSERT INTO invoice_items (id, invoiceId, serviceId, description, quantity, unitPrice, total, tenant_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of data.items) {
        const svcId = resolveValidServiceId(db, item.serviceId || null);
        insertItem.run(
          crypto.randomUUID(),
          id,
          svcId,
          item.description,
          item.quantity,
          Math.round(item.unitPrice),
          Math.round(item.quantity * item.unitPrice),
          activeTenantId
        );
      }

      if (!draft) {
        deductStockForItems(data.items, number, resolvedUserId, activeTenantId);
      }

      if (data.quoteId) {
        db.prepare(`UPDATE quotes SET status = '${QUOTE_STATUS.CONVERTI}' WHERE id = ?`).run(data.quoteId);
      }

      return {
        id,
        number,
        clientId: data.clientId,
        clientName: data.clientName,
        clientEmail: data.clientEmail || null,
        date: data.date || new Date().toISOString().split('T')[0],
        dueDate,
        subtotal: computed.subtotal,
        discount: computed.discount,
        taxBase: computed.taxBase,
        tvaAmount: computed.tvaAmount,
        tpsAmount: computed.tpsAmount,
        cssAmount: computed.cssAmount,
        total: computed.total,
        status: draft ? INVOICE_STATUS.DRAFT : INVOICE_STATUS.UNPAID,
        notes: data.notes ?? null,
        subject: data.subject ?? quoteSubject,
        items: data.items.map((it: any) => ({
          ...it,
          quantity: Number(it.quantity) || 1,
          unitPrice: Math.round(Number(it.unitPrice) || 0),
          total: Math.round((Number(it.quantity) || 1) * (Number(it.unitPrice) || 0)),
        })),
      };
    });

    return insertInvoice();
  },

  updateDraftInvoice(id: string, data: any, userId: string, role: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    const existing = InvoiceRepository.findById(id, userId, role, activeTenantId);
    if (!existing) {
      const existsInTenant = InvoiceRepository.findById(id, undefined, undefined, activeTenantId);
      if (existsInTenant) {
        throw new InvoiceServiceError('Forbidden: You can only update your own draft invoices', 403);
      }
      throw new InvoiceServiceError('Facture introuvable.', 404);
    }

    if (!isDraftStatus(existing.status)) {
      throw new InvoiceServiceError('Une facture générée est strictement immuable et ne peut pas être modifiée.', 403);
    }

    assertActiveClientForInvoice(data.clientId, tf);

    const targetDraft = data.status ? isDraftStatus(data.status) : true;
    validateDocumentItemsAndStock(data.items, targetDraft, activeTenantId);

    const computed = resolveInvoiceTotals(data);
    const dueDate = computeDefaultDueDate(data.date, data.dueDate);
    const cleanEmail =
      data.clientEmail && typeof data.clientEmail === 'string' && data.clientEmail.trim() !== ''
        ? data.clientEmail.trim()
        : null;
    const nextStatus = targetDraft ? INVOICE_STATUS.DRAFT : INVOICE_STATUS.UNPAID;
    const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;

    const updateTx = db.transaction(() => {
      db.prepare(`
        UPDATE invoices
        SET clientId = ?, clientName = ?, clientEmail = ?, date = ?, dueDate = ?,
            subtotal = ?, discount = ?, taxBase = ?, tvaAmount = ?, tpsAmount = ?, cssAmount = ?,
            total = ?, status = ?, notes = ?, subject = ?
        WHERE id = ?
      `).run(
        data.clientId,
        data.clientName,
        cleanEmail,
        data.date || existing.date,
        dueDate,
        computed.subtotal,
        computed.discount,
        computed.taxBase,
        computed.tvaAmount,
        computed.tpsAmount,
        computed.cssAmount,
        computed.total,
        nextStatus,
        data.notes ?? null,
        data.subject ?? null,
        id
      );

      const cols = db.prepare("PRAGMA table_info(invoice_items)").all() as Array<{ name: string }>;
      const hasDeletedAt = cols.some((c) => c.name === 'deletedAt');
      const existingItems = hasDeletedAt
        ? (db.prepare("SELECT id FROM invoice_items WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(id) as Array<{ id: string }>)
        : (db.prepare("SELECT id FROM invoice_items WHERE invoiceId = ?").all(id) as Array<{ id: string }>);
      const existingIds = new Set(existingItems.map((it) => it.id));
      const updatedIds = new Set<string>();

      const updateItemStmt = db.prepare(`
        UPDATE invoice_items
        SET serviceId = ?, description = ?, quantity = ?, unitPrice = ?, total = ?
        WHERE id = ? AND invoiceId = ?
      `);
      const insertItemStmt = db.prepare(`
        INSERT INTO invoice_items (id, invoiceId, serviceId, description, quantity, unitPrice, total, tenant_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of data.items) {
        const svcId = resolveValidServiceId(db, item.serviceId || null);
        const existingItemId = item.id && existingIds.has(item.id) ? item.id : null;
        if (existingItemId) {
          updateItemStmt.run(
            svcId,
            item.description,
            item.quantity,
            Math.round(item.unitPrice),
            Math.round(item.quantity * item.unitPrice),
            existingItemId,
            id
          );
          updatedIds.add(existingItemId);
        } else {
          const newId = crypto.randomUUID();
          insertItemStmt.run(
            newId,
            id,
            svcId,
            item.description,
            item.quantity,
            Math.round(item.unitPrice),
            Math.round(item.quantity * item.unitPrice),
            activeTenantId
          );
          updatedIds.add(newId);
        }
      }

      const toDeleteIds = existingItems.map((it) => it.id).filter((itId) => !updatedIds.has(itId));
      if (toDeleteIds.length > 0) {
        if (hasDeletedAt) {
          const softDeleteStmt = db.prepare(`
            UPDATE invoice_items
            SET deletedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ? AND invoiceId = ?
          `);
          for (const delId of toDeleteIds) {
            softDeleteStmt.run(delId, id);
          }
        } else {
          const hardDeleteStmt = db.prepare(`DELETE FROM invoice_items WHERE id = ? AND invoiceId = ?`);
          for (const delId of toDeleteIds) {
            hardDeleteStmt.run(delId, id);
          }
        }
      }

      if (!targetDraft) {
        deductStockForItems(data.items, existing.number, resolvedUserId, activeTenantId);
      }

      return { id, number: existing.number, status: nextStatus, items: data.items };
    });

    return updateTx();
  }
};
