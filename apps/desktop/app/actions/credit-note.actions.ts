"use server";

import { CreditNoteService, CreditNoteServiceError } from '@/lib/services/CreditNoteService';
import { LedgerRepository } from '@/lib/repositories/LedgerRepository';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { updateInvoiceStatus } from '@/lib/api/invoice-logic';
import { creditNoteCreateSchema } from '@/lib/validations';
import { assertLicenseAllowsCreation, LicenseRestrictedError } from '@/lib/api/license';
import { getErrorMessage } from '@/lib/utils/action-error';
import { getLocalTodayIso } from '@/lib/utils';
import { Permissions } from '@/lib/permissions';
import type {
  CreditNoteCreateRequest,
  CreditNoteResponse,
  CreditNoteItem,
  DbCreditNote,
  DbCreditNoteItem,
} from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';

export async function getCreditNotes(): Promise<ActionResponse<CreditNoteResponse[]>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewTeamDocuments(session.role)) {
      return { success: false, error: 'Unauthorized' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId, 'cn');
    let query = `
      SELECT cn.id, cn.number, cn.invoiceId, cn.clientId, cn.clientName, cn.date, cn.reason, cn.subtotal, cn.taxBase, cn.tvaAmount, cn.tpsAmount, cn.cssAmount, cn.total, cn.status, cn.createdAt, cn.deletedAt, cn.created_by,
             (SELECT json_group_array(json_object(
               'id', id,
               'description', description,
               'quantity', quantity,
               'unitPrice', unitPrice,
               'total', total
             )) FROM credit_note_items WHERE creditNoteId = cn.id) as items
      FROM credit_notes cn
      WHERE cn.deletedAt IS NULL${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    query += ' ORDER BY createdAt DESC';

    const notes = db.prepare(query).all(...params) as (DbCreditNote & { items: string })[];

    const formatted: CreditNoteResponse[] = notes.map((n): CreditNoteResponse => ({
      ...n,
      items: JSON.parse(n.items || '[]') as CreditNoteItem[],
    }));

    return { success: true, data: formatted };
  } catch (error) {
    console.error('[Action getCreditNotes] Error:', error);
    return { success: false, error: 'Failed to fetch credit notes' };
  }
}

export async function getCreditNoteById(id: string): Promise<ActionResponse<CreditNoteResponse>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewTeamDocuments(session.role)) {
      return { success: false, error: 'Unauthorized' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const note = db.prepare(`SELECT * FROM credit_notes WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbCreditNote | undefined;
    if (!note) return { success: false, error: 'Credit note not found' };

    const items = db.prepare('SELECT * FROM credit_note_items WHERE creditNoteId = ?').all(id) as DbCreditNoteItem[];

    const response: CreditNoteResponse = {
      ...note,
      items: items.map((item): CreditNoteItem => ({
        id: item.id,
        creditNoteId: item.creditNoteId,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      })),
    };

    return { success: true, data: response };
  } catch (error) {
    console.error('[Action getCreditNoteById] Error:', error);
    return { success: false, error: 'Failed to fetch credit note' };
  }
}

export async function createCreditNote(data: CreditNoteCreateRequest): Promise<ActionResponse<CreditNoteResponse>> {
  try {
    const session = await getSession();
    if (!session || !session.userId || !Permissions.issueCreditNote(session.role, true)) {
      return { success: false, error: 'Unauthorized' };
    }

    const validation = creditNoteCreateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const validData = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);

    // Contrôle de licence : bloquer la création si le tenant est en lecture seule
    try {
      assertLicenseAllowsCreation(activeTenantId);
    } catch (licErr: unknown) {
      if (licErr instanceof LicenseRestrictedError) {
        return { success: false, error: licErr.message };
      }
      throw licErr;
    }

    // Mission 09, lot 5 : l'équipe voit toutes les factures, mais un opérateur n'émet d'avoir que sur les siennes
    // (règle « agir sur les siens », lib/permissions.ts), comme l'écran.
    const targetInvoice = db.prepare(`SELECT created_by FROM invoices WHERE id = ? AND deletedAt IS NULL${buildTenantFilter(activeTenantId).sql}`).get(validData.invoiceId, ...buildTenantFilter(activeTenantId).params) as { created_by?: string } | undefined;
    if (targetInvoice && !Permissions.issueCreditNote(session.role, targetInvoice.created_by === session.userId)) {
      return { success: false, error: "Seul l'auteur de la facture ou un administrateur peut émettre un avoir sur cette facture." };
    }

    try {
      const result = CreditNoteService.createCreditNote(validData as CreditNoteCreateRequest, session.userId, activeTenantId);
      logAudit('CREATE', 'credit_note', result.id, `Nouvel avoir créé: ${result.number}`, session.userId, session.name || session.username || null, activeTenantId);
      return { success: true, data: result as CreditNoteResponse };
    } catch (error: unknown) {
      if (error instanceof CreditNoteServiceError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: getErrorMessage(error, "Échec de création de l'avoir") };
    }
  } catch (error) {
    console.error('[Action createCreditNote] Error:', error);
    return { success: false, error: 'Failed to create credit note' };
  }
}

export async function deleteCreditNote(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.deleteCreditNote(session.role)) return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const note = db.prepare(`SELECT * FROM credit_notes WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbCreditNote | undefined;
    if (!note) return { success: false, error: 'Credit note not found' };

    // M08-016 : supprimer un avoir annule aussi ses effets sur le stock. Les quantités qu'il avait
    // réintégrées ressortent par un mouvement tracé ; si elles ont déjà été revendues, la suppression est refusée.
    const restocks = db.prepare(`
      SELECT m.serviceId AS serviceId, SUM(m.quantity) AS quantity, s.stockQuantity AS stockQuantity,
             COALESCE(NULLIF(TRIM(s.stockItemName), ''), s.name) AS label, s.deletedAt AS serviceDeletedAt
        FROM stock_movements m JOIN services s ON s.id = m.serviceId
       WHERE m.type = 'CREDIT_NOTE_RESTOCK' AND m.referenceDoc = ? AND m.deletedAt IS NULL AND m.tenant_id = ?
       GROUP BY m.serviceId
    `).all(note.number, activeTenantId) as Array<{ serviceId: string; quantity: number; stockQuantity: number; label: string; serviceDeletedAt: string | null }>;

    for (const r of restocks) {
      if (r.serviceDeletedAt) {
        return { success: false, error: `Suppression impossible : l'article « ${r.label} » réintégré par cet avoir a été supprimé, son stock ne peut plus être corrigé.` };
      }
      if ((Number(r.stockQuantity) || 0) < (Number(r.quantity) || 0)) {
        return { success: false, error: `Suppression impossible : l'avoir avait réintégré ${r.quantity} « ${r.label} », mais il n'en reste que ${r.stockQuantity} en stock (déjà revendus ?).` };
      }
    }

    const deleteResult = db.transaction(() => {
      const result = db.prepare(`UPDATE credit_notes SET deletedAt = datetime('now'), status = 'cancelled' WHERE id = ?${tf.sql}`).run(id, ...tf.params);

      if (result.changes === 0) return null;

      for (const r of restocks) {
        StockRepository.recordStockMovement({
          serviceId: r.serviceId,
          type: 'INVENTORY_OUT',
          quantity: Number(r.quantity) || 0,
          referenceDoc: note.number,
          notes: `Annulation de l'avoir ${note.number} (suppression)`,
        }, session.userId, activeTenantId);
      }

      logAudit('DELETE', 'credit_note', id, `Avoir supprimé: ${note.number || id}`, session.userId, session.name || session.username || null, activeTenantId);

      if (note.invoiceId) {
        try {
          updateInvoiceStatus(note.invoiceId, activeTenantId);
        } catch {
          console.warn(`[Action deleteCreditNote] Could not recalculate status for invoice: ${note.invoiceId}`);
        }
      }
      return { success: true };
    })();

    if (!deleteResult) return { success: false, error: 'Credit note not found' };

    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteCreditNote] Error:', error);
    return { success: false, error: 'Failed to delete credit note' };
  }
}

/**
 * Montant remboursable au titre d'un avoir (mission 09, lot 1, C2).
 * Trop-perçu de la facture = paiements + avoirs − total TTC, diminué des remboursements déjà faits sur cette
 * facture (écritures « Remboursement Avoir Client » du livre). Le remboursement est le plus petit des deux :
 * ce trop-perçu ou le montant de l'avoir.
 */
function computeRefundableForCreditNote(
  note: DbCreditNote,
  tenantId: string | null
): { ok: true; amount: number } | { ok: false; error: string } {
  if (!note.invoiceId) {
    return { ok: false, error: "Cet avoir n'est rattaché à aucune facture : le montant payé par le client ne peut pas être vérifié." };
  }
  const tf = buildTenantFilter(tenantId);
  const invoice = db.prepare(`SELECT total FROM invoices WHERE id = ?${tf.sql}`).get(note.invoiceId, ...tf.params) as { total: number } | undefined;
  if (!invoice) return { ok: false, error: 'Facture de l\'avoir introuvable.' };

  const paid = Math.round((db.prepare(`SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoiceId = ? AND deletedAt IS NULL${tf.sql}`).get(note.invoiceId, ...tf.params) as { s: number }).s || 0);
  const credited = Math.round((db.prepare(`SELECT COALESCE(SUM(total), 0) AS s FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL AND LOWER(COALESCE(status, '')) NOT IN ('cancelled', 'annule')${tf.sql}`).get(note.invoiceId, ...tf.params) as { s: number }).s || 0);
  const alreadyRefunded = Math.round((db.prepare(`SELECT COALESCE(SUM(amount), 0) AS s FROM ledger_entries WHERE linkedInvoiceId = ? AND type = 'OUT' AND category = 'Remboursement Avoir Client' AND deletedAt IS NULL${tf.sql}`).get(note.invoiceId, ...tf.params) as { s: number }).s || 0);

  const overpaid = Math.max(0, paid + credited - Math.round(invoice.total));
  const refundable = Math.max(0, overpaid - alreadyRefunded);
  const amount = Math.min(Math.round(note.total), refundable);
  if (amount <= 0) {
    const fmt = (n: number) => new Intl.NumberFormat('fr-FR').format(n);
    return {
      ok: false,
      error: `Aucun remboursement dû : le client a payé ${fmt(paid)} FCFA pour une facture de ${fmt(Math.round(invoice.total))} FCFA, avoirs déduits (${fmt(credited)} FCFA)${alreadyRefunded > 0 ? `, et ${fmt(alreadyRefunded)} FCFA lui ont déjà été remboursés` : ''}. L'avoir réduit ce qu'il doit ; aucune somme ne sort de la caisse.`,
    };
  }
  return { ok: true, amount };
}

/**
 * Montant qui sortirait de la caisse si cet avoir était remboursé maintenant (ADR-0106). Lu avant la confirmation :
 * le montant exact est affiché, au lieu d'un décaissement déclenché d'un seul clic dans un menu.
 */
export async function getCreditNoteRefundPreview(id: string): Promise<ActionResponse<{ refundable: number; noteTotal: number }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.refundCreditNote(session.role)) {
      return { success: false, error: 'Seul un administrateur peut rembourser un avoir.' };
    }
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const note = db
      .prepare(`SELECT * FROM credit_notes WHERE id = ? AND deletedAt IS NULL${tf.sql}`)
      .get(id, ...tf.params) as DbCreditNote | undefined;
    if (!note) return { success: false, error: 'Avoir introuvable' };
    const blocked = refundBlockedReason(note);
    if (blocked) return { success: false, error: blocked };
    const refund = computeRefundableForCreditNote(note, activeTenantId);
    if (!refund.ok) return { success: false, error: refund.error };
    return { success: true, data: { refundable: refund.amount, noteTotal: Math.round(note.total) } };
  } catch (error) {
    console.error('[Action getCreditNoteRefundPreview] Error:', error);
    return { success: false, error: "Le montant à rembourser n'a pas pu être calculé." };
  }
}

function refundBlockedReason(note: DbCreditNote): string | null {
  const status = (note.status || '').toLowerCase();
  if (status === 'applied' || status === 'refunded') return 'Cet avoir est déjà soldé ou remboursé.';
  if (status === 'cancelled' || status === 'annule') return 'Cet avoir est annulé : il ne peut pas être remboursé.';
  return null;
}

export async function refundCreditNoteAction(
  id: string,
  paymentMethod: string = 'Virement Bancaire'
): Promise<ActionResponse<CreditNoteResponse>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) {
      return { success: false, error: 'Unauthorized' };
    }
    // Mission 09, lot 1 (décision du 2026-11-24) : toute sortie de caisse liée à un avoir est faite par l'administrateur.
    if (!Permissions.refundCreditNote(session.role)) {
      return { success: false, error: "Seul un administrateur peut rembourser un avoir." };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const note = db
      .prepare(`SELECT * FROM credit_notes WHERE id = ? AND deletedAt IS NULL${tf.sql}`)
      .get(id, ...tf.params) as DbCreditNote | undefined;

    if (!note) {
      return { success: false, error: 'Avoir introuvable' };
    }

    const blocked = refundBlockedReason(note);
    if (blocked) {
      return { success: false, error: blocked };
    }
    const method = String(paymentMethod || '').trim().slice(0, 100);
    if (!method) {
      return { success: false, error: 'Indiquez le mode de règlement du remboursement.' };
    }

    // Mission 09, lot 1 (C2) : on ne rembourse que ce que le client a payé en trop. Un avoir sur une facture
    // non soldée réduit ce que le client doit ; il ne fait sortir aucun argent de la caisse.
    const refund = computeRefundableForCreditNote(note, activeTenantId);
    if (!refund.ok) {
      return { success: false, error: refund.error };
    }
    const refundAmount = refund.amount;
    const isPartial = refundAmount < Math.round(note.total);
    const formattedRefund = new Intl.NumberFormat('fr-FR').format(refundAmount);

    const refundLabel = isPartial
      ? `Remboursé au client : ${formattedRefund} FCFA sur ${new Intl.NumberFormat('fr-FR').format(Math.round(note.total))} FCFA (${method})`
      : `Remboursé au client (${method})`;
    const updatedReason = (note.reason || '').toLowerCase().includes('remboursé')
      ? note.reason || refundLabel
      : `${note.reason ? `${note.reason} — ` : ''}${refundLabel}`;

    const todayIso = getLocalTodayIso();

    db.transaction(() => {
      db.prepare(
        `UPDATE credit_notes SET status = 'applied', reason = ?, updated_at = datetime('now') WHERE id = ?${tf.sql}`
      ).run(updatedReason, id, ...tf.params);

      const resolvedTenantId: string = note.tenant_id || activeTenantId || 'tenant-default';

      LedgerRepository.create({
        tenant_id: resolvedTenantId,
        date: todayIso,
        type: 'OUT',
        category: 'Remboursement Avoir Client',
        description: `Remboursement client sur avoir ${note.number}`,
        amount: refundAmount,
        paymentMethod: method,
        reference: `RMB-${note.number}`,
        counterparty: note.clientName || undefined,
        linkedInvoiceId: note.invoiceId || undefined,
        created_by: session.userId,
      });

      logAudit(
        'UPDATE',
        'credit_note',
        id,
        isPartial
          ? `Avoir ${note.number} remboursé au client : ${refundAmount} FCFA sur ${Math.round(note.total)} FCFA, limité au trop-perçu (via ${method})`
          : `Avoir ${note.number} remboursé au client (${refundAmount} FCFA via ${method})`,
        session.userId,
        session.name || session.username || null,
        activeTenantId
      );

      if (note.invoiceId) {
        try {
          updateInvoiceStatus(note.invoiceId, activeTenantId);
        } catch {
          console.warn(`[Action refundCreditNoteAction] Could not recalculate status for invoice: ${note.invoiceId}`);
        }
      }
    })();

    const updatedNote = db
      .prepare(`SELECT * FROM credit_notes WHERE id = ? AND deletedAt IS NULL${tf.sql}`)
      .get(id, ...tf.params) as DbCreditNote;

    const items = db
      .prepare('SELECT * FROM credit_note_items WHERE creditNoteId = ?')
      .all(id) as DbCreditNoteItem[];

    return {
      success: true,
      data: {
        ...updatedNote,
        items: items.map((item): CreditNoteItem => ({
          id: item.id,
          creditNoteId: item.creditNoteId,
          description: item.description,
          quantity: item.quantity,
          unitPrice: item.unitPrice,
          total: item.total,
        })),
      },
    };
  } catch (error) {
    console.error('[Action refundCreditNoteAction] Error:', error);
    return { success: false, error: getErrorMessage(error, "Échec du remboursement de l'avoir") };
  }
}
