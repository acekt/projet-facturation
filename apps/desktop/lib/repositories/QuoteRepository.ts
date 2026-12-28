import db from '@/lib/db';
import { DbQuote } from '@/lib/types/api';
import { getLocalTodayIso } from '@/lib/utils';
import { effectiveQuoteStatus } from '@/lib/utils/quote-validity';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { buildDocumentOwnershipFilter } from '@/lib/api/ownership';

export const QuoteRepository = {
  findAll(userId: string, role: string, tenantId?: string | null): (DbQuote & { items: string })[] {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'q');

    let sql = `
      SELECT q.*,
             (SELECT json_group_array(json_object(
               'id', id,
               'serviceId', serviceId,
               'description', description,
               'quantity', quantity,
               'unitPrice', unitPrice,
               'total', total
             )) FROM quote_items WHERE quoteId = q.id AND (deletedAt IS NULL OR deletedAt = '')) as items
      FROM quotes q
      WHERE q.deletedAt IS NULL${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    void role;

    sql += ` ORDER BY createdAt DESC`;

    const quotes = db.prepare(sql).all(...params) as (DbQuote & { items: string })[];
    
    // Statut effectif : un devis en cours (en attente ou envoyé) est expiré à partir du lendemain de sa date de
    // validité, à l'heure locale. Un devis converti, refusé ou brouillon garde son statut (mission 09, lot 2, C7).
    const today = getLocalTodayIso();
    return quotes.map((quote) => ({ ...quote, status: effectiveQuoteStatus(quote.status, quote.validUntil, today) }));
  },

  findById(id: string, userId?: string, role?: string, tenantId?: string | null): (DbQuote & { created_by?: string }) | undefined {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let sql = `SELECT * FROM quotes WHERE id = ? AND deletedAt IS NULL${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    sql += own.sql;
    params.push(...own.params);

    const quote = db.prepare(sql).get(...params) as (DbQuote & { created_by?: string }) | undefined;
    
    if (!quote) return quote;
    return { ...quote, status: effectiveQuoteStatus(quote.status, quote.validUntil) };
  },

  findWithStatus(id: string, userId?: string, role?: string, tenantId?: string | null): (DbQuote & { created_by?: string }) | undefined {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let sql = `SELECT status, deletedAt, created_by, number, validUntil, tenant_id FROM quotes WHERE id = ?${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    sql += own.sql;
    params.push(...own.params);

    return db.prepare(sql).get(...params) as (DbQuote & { created_by?: string }) | undefined;
  },

  softDelete(id: string, userId?: string, role?: string, tenantId?: string | null): { changes: number } {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let sql = `UPDATE quotes SET deletedAt = datetime('now') WHERE id = ?${tf.sql}`;
    const params: unknown[] = [id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    sql += own.sql;
    params.push(...own.params);

    return db.prepare(sql).run(...params);
  },

  updateStatus(id: string, status: string, userId?: string, role?: string, tenantId?: string | null): { changes: number } {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let sql = `UPDATE quotes SET status = ? WHERE id = ?${tf.sql}`;
    const params: unknown[] = [status, id, ...tf.params];

    // E2 : règle « administrateur, ou auteur » de lib/permissions.ts ; rôle vide ou inconnu → aucune ligne.
    const own = buildDocumentOwnershipFilter(userId, role);
    sql += own.sql;
    params.push(...own.params);

    return db.prepare(sql).run(...params);
  }
};
