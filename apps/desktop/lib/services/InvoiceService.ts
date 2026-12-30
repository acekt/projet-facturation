import db from '@/lib/db';
import { isQuoteValidityExpired } from '@/lib/utils/quote-validity';
import crypto from 'crypto';
import { getNextNumber, isProvisionalInvoiceNumber, provisionalInvoiceNumber, PROVISIONAL_INVOICE_PREFIX } from '@/lib/api/numbering';
import { getLocalTodayIso } from '@/lib/utils';
import { documentDatesError } from '@/lib/utils/iso-date';
import { plural } from '@/lib/utils/french';
import { resolveDueDate } from '@/lib/utils/payment-terms';
import { DbClient } from '@/lib/types/api';
import { QUOTE_STATUS, INVOICE_STATUS } from '@/lib/constants';
import { Permissions, isDocumentOwner } from '@/lib/permissions';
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

/**
 * Renvoie l'identifiant s'il existe localement, sinon null.
 * Lot L8 (ADR-0101, T4 / BD-08) : plus de repli sur le premier administrateur, qui attribuait le document à une
 * autre personne. Les appelants conservent alors l'identifiant réel de l'auteur (`|| userId`) ; `created_by`
 * n'a pas de clé étrangère vers `users`.
 */
export function resolveValidLocalUserId(dbInstance: any, userId?: string | null): string | null {
  if (!userId) return null;
  const exists = dbInstance.prepare('SELECT id FROM users WHERE id = ?').get(userId);
  return exists ? userId : null;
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

export const assertActiveClientForInvoice = (clientId: string, tf: { sql: string; params: any[] }): void => {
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

const getLegalMentions = (): string | null =>
  (db.prepare('SELECT mentionsLegales FROM settings WHERE id = 1').get() as { mentionsLegales?: string | null } | undefined)
    ?.mentionsLegales ?? null;

/** Une échéance antérieure à la facture, ou une remise supérieure au total, est une erreur de saisie (ADR-0106). */
const assertConsistentInvoice = (date: string, dueDate: string, computed: { discount: number; subtotal: number }): void => {
  const datesError = documentDatesError('facture', date, dueDate);
  if (datesError) throw new InvoiceServiceError(datesError, 400);
  if (computed.discount > computed.subtotal) {
    throw new InvoiceServiceError('La remise ne peut pas dépasser le total HT.', 400);
  }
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
        // Le stock se compte en unités entières : 1,5 article facturé retirait 2 du stock.
        if (!Number.isInteger(totalQty)) {
          throw new InvoiceServiceError(
            `« ${service.name} » est suivi en stock : sa quantité doit être un nombre entier.`,
            400
          );
        }
        const available = Number(service.stockQuantity) || 0;
        if (totalQty > available) {
          // Le nom affiché sur la ligne du document, pas le libellé interne du stock.
          throw new InvoiceServiceError(
            `Stock insuffisant pour « ${service.name} » : ${totalQty} demandé${plural(totalQty)}, ${available} en stock. Réapprovisionnez l'article ou réduisez la quantité.`,
            400
          );
        }
      }
    }
  }
}

export const deductStockForItems = (
  items: Array<{ serviceId?: string | null; quantity: number }>,
  invoiceNumber: string,
  resolvedUserId: string,
  activeTenantId?: string | null
): void => {
  for (const item of items) {
    const svcId = resolveValidServiceId(db, item.serviceId || null);
    if (!svcId) continue;
    // M08-017 : une prestation du catalogue non suivie en stock ne produit aucun mouvement
    // (sans masquer les vraies erreurs de stock, qui continuent d'annuler la facture).
    const tracked = db.prepare('SELECT trackStock FROM services WHERE id = ?').get(svcId) as { trackStock: number } | undefined;
    if (!tracked || Number(tracked.trackStock) !== 1) continue;
    StockRepository.recordStockMovement({
      serviceId: svcId,
      type: 'INVOICE_DEDUCTION',
      quantity: item.quantity,
      referenceDoc: invoiceNumber,
    }, resolvedUserId, activeTenantId ?? undefined);
  }
};

/**
 * Garde chronologique de la numérotation (mission 09, lot 3, décision du 2026-11-24) : l'année du numéro suit la
 * date de la facture, donc une facture émise ne peut être datée ni dans le futur, ni avant la dernière facture
 * émise. Les numéros suivent ainsi toujours l'ordre des dates.
 */
export function assertInvoiceDateChronology(invoiceDate: string, tenantId: string | null, excludeInvoiceId?: string): void {
  if (!/^\d{4}-\d{2}-\d{2}/.test(invoiceDate || '')) {
    throw new InvoiceServiceError('Date de facture invalide (format attendu : AAAA-MM-JJ).', 400);
  }
  const date = invoiceDate.slice(0, 10);
  const today = getLocalTodayIso();
  const fr = (iso: string) => iso.split('-').reverse().join('/');
  if (date > today) {
    throw new InvoiceServiceError(`La date de la facture (${fr(date)}) ne peut pas être dans le futur.`, 400);
  }
  const tf = buildTenantFilter(tenantId);
  const last = db
    .prepare(
      `SELECT number, date FROM invoices
        WHERE UPPER(COALESCE(status, '')) NOT IN ('DRAFT', 'BROUILLON')
          AND number NOT LIKE '${PROVISIONAL_INVOICE_PREFIX}%'
          AND id != ?${tf.sql}
        ORDER BY date DESC, createdAt DESC LIMIT 1`
    )
    .get(excludeInvoiceId ?? '', ...tf.params) as { number: string; date: string } | undefined;
  if (last?.date && date < last.date.slice(0, 10)) {
    throw new InvoiceServiceError(
      `La date de la facture (${fr(date)}) ne peut pas être antérieure à celle de la dernière facture émise (${last.number}, du ${fr(last.date.slice(0, 10))}) : la numérotation doit suivre l'ordre des dates.`,
      400
    );
  }
}

export const InvoiceService = {
  createInvoice(data: any, userId: string, role: string, tenantId?: string | null) {
    // E1 : défense en profondeur — le service refuse lui aussi un rôle non reconnu, quel que soit l'appelant.
    if (!Permissions.createInvoice(role)) {
      throw new InvoiceServiceError('Forbidden: votre rôle ne permet pas de créer une facture', 403);
    }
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
      // E2 : règle manageOwnQuote de lib/permissions.ts (administrateur, ou auteur du devis).
      if (!Permissions.manageOwnQuote(role, isDocumentOwner(quote.created_by, userId))) {
        throw new InvoiceServiceError('Forbidden: You can only invoice your own quotes', 403);
      }
      if (quote.deletedAt !== null) {
        throw new InvoiceServiceError('Le devis associé a été supprimé.', 400);
      }
      if (quote.status === QUOTE_STATUS.CONVERTI) {
        throw new InvoiceServiceError('Ce devis a déjà été converti en facture.', 400);
      }
      if (quote.status === QUOTE_STATUS.REFUSE) {
        throw new InvoiceServiceError('Ce devis a été refusé par le client : il ne peut pas être facturé.', 400);
      }
      if (isQuoteValidityExpired(quote.validUntil)) {
        throw new InvoiceServiceError('Impossible de convertir : ce devis a expiré.', 400);
      }
      quoteSubject = quote.subject ?? null;
    }

    const draft = isDraftStatus(data.status);
    validateDocumentItemsAndStock(data.items, draft, activeTenantId);

    const computed = resolveInvoiceTotals(data);
    const id = crypto.randomUUID();
    const invoiceDate: string = data.date || getLocalTodayIso();
    const dueDate = resolveDueDate(invoiceDate, data.dueDate, getLegalMentions());
    assertConsistentInvoice(invoiceDate, dueDate, computed);
    if (!draft) {
      assertInvoiceDateChronology(invoiceDate, activeTenantId);
    }

    const insertInvoice = db.transaction(() => {
      // Mission 09, lot 3 (C4) : un brouillon n'a qu'une référence provisoire ; le numéro définitif, dont l'année
      // suit la date de la facture, n'est attribué qu'à l'émission. Supprimer un brouillon ne laisse plus de trou.
      const number = draft ? provisionalInvoiceNumber(id) : getNextNumber('invoice', invoiceDate);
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
        invoiceDate,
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
        date: invoiceDate,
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

    // E1/E2 : la facture est cherchée dans l'organisation, puis la règle editDraftInvoice (administrateur, ou auteur
    // du brouillon) est appliquée explicitement. Un rôle vide ou inconnu est refusé, même pour son propre document.
    const existing = InvoiceRepository.findById(id, undefined, undefined, activeTenantId);
    if (!existing) {
      throw new InvoiceServiceError('Facture introuvable.', 404);
    }
    if (!Permissions.editDraftInvoice(role, isDocumentOwner(existing.created_by, userId))) {
      throw new InvoiceServiceError('Forbidden: You can only update your own draft invoices', 403);
    }

    if (!isDraftStatus(existing.status)) {
      throw new InvoiceServiceError('Une facture générée est strictement immuable et ne peut pas être modifiée.', 403);
    }

    assertActiveClientForInvoice(data.clientId, tf);

    const targetDraft = data.status ? isDraftStatus(data.status) : true;
    validateDocumentItemsAndStock(data.items, targetDraft, activeTenantId);

    const computed = resolveInvoiceTotals(data);
    const invoiceDate: string = data.date || existing.date;
    const dueDate = resolveDueDate(invoiceDate, data.dueDate, getLegalMentions());
    assertConsistentInvoice(invoiceDate, dueDate, computed);
    const cleanEmail =
      data.clientEmail && typeof data.clientEmail === 'string' && data.clientEmail.trim() !== ''
        ? data.clientEmail.trim()
        : null;
    const nextStatus = targetDraft ? INVOICE_STATUS.DRAFT : INVOICE_STATUS.UNPAID;
    const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;
    if (!targetDraft) {
      // Émission du brouillon (mission 09, lot 3) : garde chronologique avant toute écriture.
      assertInvoiceDateChronology(invoiceDate, activeTenantId, id);
    }

    const updateTx = db.transaction(() => {
      // Numéro définitif attribué à l'émission. Un ancien brouillon qui détenait déjà un numéro définitif le garde.
      let finalNumber: string = existing.number;
      if (!targetDraft && isProvisionalInvoiceNumber(existing.number)) {
        finalNumber = getNextNumber('invoice', invoiceDate);
        db.prepare('UPDATE invoices SET number = ? WHERE id = ?').run(finalNumber, id);
      }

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
        deductStockForItems(data.items, finalNumber, resolvedUserId, activeTenantId);
      }

      return { id, number: finalNumber, status: nextStatus, items: data.items };
    });

    return updateTx();
  }
};
