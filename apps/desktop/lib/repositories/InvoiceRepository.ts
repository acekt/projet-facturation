import db from '@/lib/db';
import crypto from 'crypto';
import { DbInvoice, DbQuoteItem } from '@/lib/types/api';
import { ROLES, INVOICE_STATUS } from '@/lib/constants';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { resolveValidServiceId } from '@/lib/services/InvoiceService';

function repairEmptyInvoicesIfNeeded(activeTenantId?: string | null) {
  try {
    const emptyInvoices = db.prepare(`
      SELECT i.id, i.number, i.quoteId, i.subject, i.subtotal, i.taxBase, i.total, i.tenant_id
      FROM invoices i
      WHERE i.deletedAt IS NULL
        AND i.total > 0
        AND (SELECT COUNT(1) FROM invoice_items ii WHERE ii.invoiceId = i.id AND (ii.deletedAt IS NULL OR ii.deletedAt = '')) = 0
    `).all() as Array<{
      id: string;
      number: string;
      quoteId: string | null;
      subject: string | null;
      subtotal: number;
      taxBase: number;
      total: number;
      tenant_id: string | null;
    }>;

    if (emptyInvoices.length === 0) return;

    const insertItem = db.prepare(`
      INSERT INTO invoice_items (id, invoiceId, serviceId, description, quantity, unitPrice, total, tenant_id, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const nowIso = new Date().toISOString();

    db.transaction(() => {
      for (const inv of emptyInvoices) {
        const tenant = inv.tenant_id || activeTenantId;
        let quoteItems: DbQuoteItem[] = [];
        if (inv.quoteId) {
          quoteItems = db.prepare(
            "SELECT * FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')"
          ).all(inv.quoteId) as DbQuoteItem[];
        }

        if (quoteItems.length > 0) {
          for (const qi of quoteItems) {
            const validSvcId = resolveValidServiceId(db, qi.serviceId);
            insertItem.run(
              crypto.randomUUID(),
              inv.id,
              validSvcId,
              qi.description,
              qi.quantity,
              Math.round(Number(qi.unitPrice) || 0),
              Math.round(Number(qi.total) || 0),
              tenant,
              nowIso
            );
          }
        } else {
          const fallbackAmt = Math.round(Number(inv.subtotal) || Number(inv.taxBase) || Number(inv.total) || 0);
          const fallbackDesc = (inv.subject || '').trim() || `Prestation facturée (${inv.number})`;
          insertItem.run(
            crypto.randomUUID(),
            inv.id,
            null,
            fallbackDesc,
            1,
            fallbackAmt,
            fallbackAmt,
            tenant,
            nowIso
          );
        }
      }
    })();
  } catch {
    // Non bloquant
  }
}

export const InvoiceRepository = {
  findAll(userId: string, role: string, tenantId?: string | null): (DbInvoice & { items: string; payments: string })[] {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    repairEmptyInvoicesIfNeeded(activeTenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT i.id, i.number, i.quoteId, i.clientId, i.clientName, i.clientEmail, i.date, i.dueDate, i.subtotal, i.discount, i.taxBase, i.tvaAmount, i.tpsAmount, i.cssAmount, i.total, i.notes, i.subject, i.status, i.deletedAt, i.createdAt, i.created_by, i.tenant_id,
             (SELECT json_group_array(json_object(
               'id', id,
               'serviceId', serviceId,
               'description', description,
               'quantity', quantity,
               'unitPrice', unitPrice,
               'total', total
             )) FROM invoice_items WHERE invoiceId = i.id AND (deletedAt IS NULL OR deletedAt = '')) as items,
             (SELECT json_group_array(json_object(
               'id', id,
               'amount', amount,
               'paymentMethod', paymentMethod,
               'date', date
             )) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL) as payments
      FROM invoices i
      WHERE i.deletedAt IS NULL${tf.sql}
    `;
    const params: unknown[] = [...tf.params];

    if (role !== ROLES.ADMIN) {
      query += ' AND i.created_by = ?';
      params.push(userId);
    }

    query += ' ORDER BY createdAt DESC';

    return db.prepare(query).all(...params) as (DbInvoice & { items: string; payments: string })[];
  },

  findById(id: string, userId?: string, role?: string, tenantId?: string | null): DbInvoice | undefined {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `SELECT * FROM invoices WHERE id = ? AND deletedAt IS NULL${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    if (role && role !== ROLES.ADMIN && userId) {
      query += ' AND created_by = ?';
      params.push(userId);
    }

    return db.prepare(query).get(...params) as DbInvoice | undefined;
  },

  softDelete(id: string, userId?: string, role?: string, tenantId?: string | null): { changes: number } {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `UPDATE invoices SET deletedAt = datetime('now'), status = '${INVOICE_STATUS.CANCELLED}' WHERE id = ?${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    if (role && role !== ROLES.ADMIN && userId) {
      query += ' AND created_by = ?';
      params.push(userId);
    }

    return db.prepare(query).run(...params);
  },

  updateQuoteStatus(quoteId: string, status: string): void {
    db.prepare(`UPDATE quotes SET status = ? WHERE id = ?`).run(status, quoteId);
  }
};
