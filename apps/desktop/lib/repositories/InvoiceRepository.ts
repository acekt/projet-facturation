import db from '@/lib/db';
import { DbInvoice } from '@/lib/types/api';
import { INVOICE_STATUS } from '@/lib/constants';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { buildDocumentOwnershipFilter } from '@/lib/api/ownership';

export const InvoiceRepository = {
  /**
   * Détection EN LECTURE SEULE des factures sans ligne (Mission 06, ADR-0089).
   * Remplace l'ancienne « réparation » exécutée à chaque lecture : signalement uniquement,
   * aucune ligne n'est créée ni modifiée. Tenant obligatoire (aucun filtre ouvert).
   */
  findInvoicesWithoutLines(tenantId: string | null | undefined): Array<{ id: string; number: string; total: number; quoteId: string | null; quoteLines: number }> {
    if (!tenantId || tenantId.trim() === '') return [];
    return db.prepare(`
      SELECT i.id, i.number, i.total, i.quoteId,
             (SELECT COUNT(1) FROM quote_items qi
               WHERE qi.quoteId = i.quoteId AND (qi.deletedAt IS NULL OR qi.deletedAt = '')) AS quoteLines
        FROM invoices i
       WHERE i.deletedAt IS NULL
         AND i.tenant_id = ?
         AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                          WHERE ii.invoiceId = i.id AND (ii.deletedAt IS NULL OR ii.deletedAt = ''))
       ORDER BY i.number
    `).all(tenantId.trim()) as Array<{ id: string; number: string; total: number; quoteId: string | null; quoteLines: number }>;
  },

  findAll(userId: string, role: string, tenantId?: string | null): (DbInvoice & { items: string; payments: string })[] {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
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
               'date', date,
               'reference', reference
             )) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL) as payments
      FROM invoices i
      WHERE i.deletedAt IS NULL${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    void role;

    query += ' ORDER BY createdAt DESC';

    return db.prepare(query).all(...params) as (DbInvoice & { items: string; payments: string })[];
  },

  findById(id: string, userId?: string, role?: string, tenantId?: string | null): DbInvoice | undefined {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `SELECT * FROM invoices WHERE id = ? AND deletedAt IS NULL${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    query += own.sql;
    params.push(...own.params);

    return db.prepare(query).get(...params) as DbInvoice | undefined;
  },

  /**
   * Annulation d'une facture ÉMISE (M08-013) : seul le statut change. La facture reste consultable,
   * avec son numéro et le badge « Annulée », et l'avoir qui la neutralise continue de la référencer.
   */
  cancel(id: string, userId?: string, role?: string, tenantId?: string | null): { changes: number } {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `UPDATE invoices SET status = '${INVOICE_STATUS.CANCELLED}' WHERE id = ? AND deletedAt IS NULL${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    query += own.sql;
    params.push(...own.params);

    return db.prepare(query).run(...params);
  },

  /** Suppression logique : réservée aux BROUILLONS (aucun stock déduit, aucun avoir). */
  softDelete(id: string, userId?: string, role?: string, tenantId?: string | null): { changes: number } {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `UPDATE invoices SET deletedAt = datetime('now'), status = '${INVOICE_STATUS.CANCELLED}' WHERE id = ?${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    query += own.sql;
    params.push(...own.params);

    return db.prepare(query).run(...params);
  },

  updateQuoteStatus(quoteId: string, status: string): void {
    db.prepare(`UPDATE quotes SET status = ? WHERE id = ?`).run(status, quoteId);
  }
};
