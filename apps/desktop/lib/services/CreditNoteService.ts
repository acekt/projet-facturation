import db from '@/lib/db';
import crypto from 'crypto';
import { getNextNumber } from '@/lib/api/numbering';
import { DbInvoice, DbSettings, CreditNoteCreateRequest } from '@/lib/types/api';
import { INVOICE_STATUS } from '@/lib/constants';
import { computeTotals } from '@/lib/math-logic';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { updateInvoiceStatus } from '@/lib/api/invoice-logic';
import { resolveValidLocalUserId, resolveValidServiceId } from './InvoiceService';

export class CreditNoteServiceError extends Error {
  constructor(public message: string, public status: number) {
    super(message);
  }
}

const getSettingsStmt = db.prepare('SELECT companyCode, tvaRate, tpsRate, cssRate FROM settings WHERE id = 1');
const insertCreditNoteStmt = db.prepare(`
  INSERT INTO credit_notes (
    id, number, invoiceId, clientId, clientName, date, reason,
    subtotal, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertCreditNoteItemStmt = db.prepare(`
  INSERT INTO credit_note_items (id, creditNoteId, serviceId, description, quantity, unitPrice, total, tenant_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const updateInvoiceStatusStmt = db.prepare(`UPDATE invoices SET status = '${INVOICE_STATUS.CANCELLED}' WHERE id = ?`);

export const CreditNoteService = {
  createCreditNote(data: CreditNoteCreateRequest, userId: string, tenantId?: string | null) {
    const { invoiceId, reason, items } = data;
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    const invoice = db.prepare(`SELECT * FROM invoices WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(invoiceId, ...tf.params) as DbInvoice | undefined;
    if (!invoice) {
      throw new CreditNoteServiceError('Invoice not found', 404);
    }

    if (invoice.status === INVOICE_STATUS.CANCELLED) {
      throw new CreditNoteServiceError('Cannot create a credit note for an already cancelled invoice', 400);
    }

    const settings = getSettingsStmt.get() as (DbSettings & { tvaRate: number; tpsRate?: number; cssRate: number }) | undefined;
    if (!settings) {
      throw new CreditNoteServiceError('Settings not found', 500);
    }

    // Contrôle d'unicité stricte des prestations sur l'avoir
    const seenServiceIds = new Map<string, number>();
    const seenDescriptions = new Map<string, number>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const lineNum = i + 1;
      const rawSvcId = (it as any).serviceId ? String((it as any).serviceId).trim() : null;
      const normDesc = it.description ? it.description.trim().toLowerCase() : "";

      if (rawSvcId) {
        if (seenServiceIds.has(rawSvcId)) {
          throw new CreditNoteServiceError(
            `Un même service ne peut pas être ajouté plusieurs fois sur l'avoir (Ligne ${lineNum} fait doublon avec Ligne ${seenServiceIds.get(rawSvcId)}). Veuillez regrouper la quantité sur une seule ligne.`,
            400
          );
        }
        seenServiceIds.set(rawSvcId, lineNum);
      } else if (normDesc) {
        if (seenDescriptions.has(normDesc)) {
          throw new CreditNoteServiceError(
            `La prestation « ${it.description} » figure déjà sur la Ligne ${seenDescriptions.get(normDesc)}. Veuillez regrouper la quantité sur une seule ligne.`,
            400
          );
        }
        seenDescriptions.set(normDesc, lineNum);
      }
    }

    db.exec("INSERT OR IGNORE INTO sequences (name, current_value) VALUES ('credit_note', 0)");

    const id = crypto.randomUUID();
    const targetTenantId = invoice.tenant_id || activeTenantId;

    const insertCreditNote = db.transaction(() => {
      const number = getNextNumber('credit_note');

      const applyCss = data.applyCss !== undefined ? data.applyCss : Boolean(invoice.cssAmount && invoice.cssAmount > 0);
      const applyTps = data.applyTps !== undefined ? data.applyTps : Boolean(invoice.tpsAmount && invoice.tpsAmount > 0);
      const applyTva = data.applyTva !== undefined ? data.applyTva : (invoice.tvaAmount > 0);

      const rates = {
        tvaRate: applyTva ? (settings.tvaRate || 18) : 0,
        tpsRate: applyTps ? (settings.tpsRate || 9.5) : 0,
        cssRate: applyCss ? (settings.cssRate || 1) : 0,
      };
      const computed = computeTotals(items, 0, rates);

      const existingCNs = db.prepare(`SELECT COALESCE(SUM(total), 0) as totalCredited FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')${tf.sql}`).get(invoice.id, ...tf.params) as { totalCredited: number } | undefined;
      const totalAlreadyCredited = Math.round(existingCNs?.totalCredited || 0);
      const invoiceTotal = Math.round(invoice.total);

      if (totalAlreadyCredited + computed.total > invoiceTotal) {
        throw new CreditNoteServiceError(
          `Le montant cumulé des avoirs (${totalAlreadyCredited + computed.total} XAF) dépasse le montant total de la facture (${invoiceTotal} XAF).`,
          400
        );
      }

      insertCreditNoteStmt.run(
        id,
        number,
        invoice.id,
        invoice.clientId,
        invoice.clientName,
        new Date().toISOString().split('T')[0],
        reason,
        computed.subtotal,
        computed.taxBase,
        computed.tvaAmount,
        computed.tpsAmount,
        computed.cssAmount,
        computed.total,
        'open',
        resolveValidLocalUserId(db, userId) || userId,
        targetTenantId
      );

      const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;

      for (const item of items) {
        const svcId = resolveValidServiceId(db, (item as any).serviceId);
        insertCreditNoteItemStmt.run(
          crypto.randomUUID(),
          id,
          svcId,
          item.description,
          item.quantity,
          Math.round(item.unitPrice),
          Math.round(item.quantity * item.unitPrice),
          targetTenantId
        );

        if (svcId) {
          try {
             StockRepository.recordStockMovement({
               serviceId: svcId,
               type: 'CREDIT_NOTE_RESTOCK',
               quantity: item.quantity,
               referenceDoc: number,
             }, resolvedUserId, targetTenantId);
          } catch (e) {
             // Ignore if it's not a valid service or doesn't track stock
          }
        }
      }

      if (totalAlreadyCredited + computed.total >= invoiceTotal) {
        if (targetTenantId) {
          const tf = buildTenantFilter(targetTenantId);
          db.prepare(`UPDATE invoices SET status = '${INVOICE_STATUS.CANCELLED}' WHERE id = ?${tf.sql}`).run(invoice.id, ...tf.params);
        } else {
          updateInvoiceStatusStmt.run(invoice.id);
        }
      }

      return { id, number };
    });

    return insertCreditNote();
  }
};
