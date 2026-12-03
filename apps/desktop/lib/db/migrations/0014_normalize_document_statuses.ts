import Database from 'better-sqlite3';
import { Migration } from './types';

/**
 * Mission 09, lot 2 (ADR-0096) — normalisation des statuts de documents.
 *
 * Factures :
 *  - le RETARD se calcule à partir de l'échéance ; il n'est plus enregistré. Les statuts hérités qui ne
 *    décrivent pas l'état de paiement (OVERDUE, pending, sent, open) et les variantes en minuscules
 *    (paid, partially_paid, partial) sont remplacés par le statut RECALCULÉ à partir des paiements et des
 *    avoirs, selon la règle de `updateInvoiceStatus` (lib/api/invoice-logic.ts) ;
 *  - 'cancelled' devient 'CANCELLED' ; 'BROUILLON' devient 'draft' (seule écriture admise par la contrainte
 *    CHECK de la table pour un brouillon).
 * Devis : variantes héritées ramenées au vocabulaire de l'application (EN_ATTENTE, ENVOYE, REFUSE, CONVERTI,
 *  EXPIRED, draft). L'expiration reste calculée à l'affichage (lib/utils/quote-validity.ts).
 *
 * Les lignes modifiées reçoivent un `updated_at` à jour (si la colonne existe), pour que la synchronisation
 * Cloud propage la valeur corrigée. Idempotente : une seconde exécution ne modifie rien.
 */
export const migration0014: Migration = {
  version: 14,
  name: '0014_normalize_document_statuses',
  up(db: Database.Database) {
    const columns = (table: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
    const nowIso = new Date().toISOString();

    const invoiceCols = columns('invoices');
    if (invoiceCols.length > 0) {
      const touch = invoiceCols.includes('updated_at') ? `, updated_at = '${nowIso}'` : '';
      const paid = `(SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.invoiceId = invoices.id AND (p.deletedAt IS NULL OR p.deletedAt = ''))`;
      const credited = `(SELECT COALESCE(SUM(n.total), 0) FROM credit_notes n WHERE n.invoiceId = invoices.id AND (n.deletedAt IS NULL OR n.deletedAt = ''))`;
      db.prepare(`
        UPDATE invoices SET status = CASE
            WHEN ROUND(${credited}) >= ROUND(total) THEN 'CANCELLED'
            WHEN ROUND(${paid}) + ROUND(${credited}) >= ROUND(total) THEN CASE WHEN ROUND(${paid}) > 0 THEN 'PAID' ELSE 'CANCELLED' END
            WHEN ROUND(${paid}) + ROUND(${credited}) > 0 THEN 'PARTIALLY_PAID'
            ELSE 'UNPAID'
          END${touch}
        WHERE status IN ('OVERDUE', 'overdue', 'pending', 'sent', 'open', 'paid', 'partially_paid', 'partial')
      `).run();
      db.prepare(`UPDATE invoices SET status = 'CANCELLED'${touch} WHERE status = 'cancelled'`).run();
      db.prepare(`UPDATE invoices SET status = 'draft'${touch} WHERE status = 'BROUILLON'`).run();
    }

    const quoteCols = columns('quotes');
    if (quoteCols.length > 0) {
      const touch = quoteCols.includes('updated_at') ? `, updated_at = '${nowIso}'` : '';
      const mapping: Array<[string, string]> = [
        ['EXPIRE', 'EXPIRED'],
        ['sent', 'ENVOYE'],
        ['rejected', 'REFUSE'],
        ['converti', 'CONVERTI'],
        ['BROUILLON', 'draft'],
        ['VALIDE', 'EN_ATTENTE'],
        ['accepted', 'EN_ATTENTE'],
      ];
      const stmt = db.prepare(`UPDATE quotes SET status = ?${touch} WHERE status = ?`);
      for (const [from, to] of mapping) stmt.run(to, from);
    }
  },
};
