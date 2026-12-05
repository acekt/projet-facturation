"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import crypto from 'crypto';
import { paymentCreateSchema } from '@/lib/validations';
import { updateInvoiceStatus } from '@/lib/api/invoice-logic';
import { getLocalTodayIso, parseDateInputToIso } from '@/lib/utils';
import type { PaymentCreateRequest, PaymentResponse, DbPayment } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';
import { LedgerRepository } from '@/lib/repositories/LedgerRepository';
import { Permissions, PAYMENT_CANCEL_REASON_MIN_LENGTH } from '@/lib/permissions';
import { PaymentRepository, ClientPaymentHistoryRow, InvoicePaymentHistoryRow } from '@/lib/repositories/PaymentRepository';

export async function getPayments(): Promise<ActionResponse<PaymentResponse[]>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Tenant introuvable' };
    const tf = buildTenantFilter(activeTenantId);
    let query = `SELECT id, invoiceId, amount, paymentMethod, date, reference, createdAt, deletedAt, created_by FROM payments WHERE deletedAt IS NULL${tf.sql}`;
    const params: unknown[] = [...tf.params];
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    query += ' ORDER BY createdAt DESC';

    const payments = db.prepare(query).all(...params) as DbPayment[];
    const paymentResponses: PaymentResponse[] = payments.map((payment): PaymentResponse => ({
      id: payment.id,
      invoiceId: payment.invoiceId,
      amount: payment.amount,
      paymentMethod: payment.paymentMethod,
      date: payment.date,
      reference: payment.reference,
      createdAt: payment.createdAt,
      deletedAt: payment.deletedAt,
      created_by: payment.created_by,
    }));

    return { success: true, data: paymentResponses };
  } catch (error) {
    console.error('[Action getPayments] Error:', error);
    return { success: false, error: 'Failed to fetch payments' };
  }
}

export async function createPayment(data: PaymentCreateRequest): Promise<ActionResponse<{ id: string, newStatus: string, reference?: string }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.recordPayment(session.role)) return { success: false, error: "Votre rôle ne permet pas d'enregistrer un paiement." };

    const validation = paymentCreateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const { invoiceId, amount, paymentMethod, date, reference } = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Tenant introuvable' };
    const tf = buildTenantFilter(activeTenantId);

    const checkInvoiceStmt = db.prepare(`
      SELECT i.number, i.total, i.status, i.created_by, c.name as clientName
      FROM invoices i
      LEFT JOIN clients c ON i.clientId = c.id
      WHERE i.id = ? AND i.deletedAt IS NULL${tf.sql.replace(/tenant_id/g, 'i.tenant_id')}
    `);
    const invoice = checkInvoiceStmt.get(invoiceId, ...tf.params) as { number?: string; total: number; status?: string; created_by?: string; clientName?: string } | undefined;

    if (!invoice) return { success: false, error: 'Facture introuvable ou supprimée' };
    // Une facture annulée (désormais visible, M08-013) ou un brouillon (M08-015) n'est jamais encaissé.
    const invoiceStatus = String(invoice.status || '').toUpperCase();
    if (invoiceStatus === 'CANCELLED' || invoiceStatus === 'ANNULEE') {
      return { success: false, error: 'Cette facture est annulée : aucun paiement ne peut y être enregistré.' };
    }
    if (invoiceStatus === 'DRAFT' || invoiceStatus === 'BROUILLON') {
      return { success: false, error: 'Cette facture est un brouillon : validez-la avant d\'enregistrer un paiement.' };
    }
    // Mission 09, lot 4 (décision du 2026-11-24) : tout opérateur encaisse n'importe quelle facture émise ;
    // le paiement reste tracé au nom de celui qui encaisse (created_by, livre, journal d'audit).

    const checkTotalPaidStmt = db.prepare(`SELECT COALESCE(SUM(amount), 0) as totalPaid FROM payments WHERE invoiceId = ? AND deletedAt IS NULL${tf.sql}`);
    const paidResult = checkTotalPaidStmt.get(invoiceId, ...tf.params) as { totalPaid: number };
    const checkCreditedStmt = db.prepare(`SELECT COALESCE(SUM(total), 0) as totalCredited FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '') AND LOWER(COALESCE(status, '')) != 'cancelled'${tf.sql}`);
    const creditedResult = checkCreditedStmt.get(invoiceId, ...tf.params) as { totalCredited: number };
    const totalPaid = Math.round(paidResult.totalPaid || 0);
    const totalCredited = Math.round(creditedResult.totalCredited || 0);
    const totalTTC = Math.round(invoice.total);
    const remaining = Math.max(0, totalTTC - totalPaid - totalCredited);

    if (Math.round(amount) > remaining) {
      const formattedAmt = new Intl.NumberFormat('fr-FR').format(Math.round(amount));
      const formattedRem = new Intl.NumberFormat('fr-FR').format(Math.round(remaining));
      return { success: false, error: `Le montant du paiement (${formattedAmt} FCFA) excède le reste à charge de la facture (${formattedRem} FCFA)` };
    }

    const id = crypto.randomUUID();
    const resolvedIsoDate = parseDateInputToIso(date) || getLocalTodayIso();
    const [refYear, refMonth, refDay] = resolvedIsoDate.split('-');
    const resolvedFrCompactDate =
      refYear && refMonth && refDay ? `${refDay}${refMonth}${refYear}` : getLocalTodayIso().split('-').reverse().join('');
    const resolvedReference =
      reference && reference.trim() !== ''
        ? reference.trim()
        : `REG-${resolvedFrCompactDate}-${String(Math.floor(1000 + Math.random() * 9000))}`;

    const insertPayment = db.transaction(() => {
      db.prepare(`
        INSERT INTO payments (id, invoiceId, amount, paymentMethod, date, reference, created_by, tenant_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, invoiceId, Math.round(amount), paymentMethod, date, resolvedReference, session.userId, activeTenantId);

      const newStatus = updateInvoiceStatus(invoiceId, activeTenantId);

      // Auto-sync with ledger
      LedgerRepository.create({
        tenant_id: activeTenantId,
        date,
        type: 'IN',
        category: 'Ventes & Facturation',
        description: `Paiement reçu pour facture ${invoice.number || invoiceId}`,
        amount: Math.round(amount),
        paymentMethod,
        reference: resolvedReference,
        counterparty: invoice.clientName || 'Client inconnu',
        linkedInvoiceId: invoiceId,
        linkedPaymentId: id,
        created_by: session.userId,
      });

      const formattedAmt = new Intl.NumberFormat('fr-FR').format(Math.round(amount));
      logAudit('CREATE', 'payment', id, `Paiement enregistré: ${formattedAmt} FCFA sur facture ${invoice.number || invoiceId} (${resolvedReference})`, session.userId, session.name || session.username || null, activeTenantId);
      return { id, newStatus, reference: resolvedReference };
    });

    const result = insertPayment();
    return { success: true, data: result };
  } catch (error) {
    console.error('[Action createPayment] Error:', error);
    return { success: false, error: "Échec de l'enregistrement du paiement." };
  }
}

/**
 * Annule un paiement enregistré par erreur (mission 09, lot 4, constat C5) : administrateur, motif obligatoire.
 * Suppression logique du paiement et de son écriture au livre, statut de la facture recalculé, trace d'audit
 * avec le motif. Refusée si la facture a donné lieu à des remboursements que le paiement justifiait.
 */
export async function deletePayment(id: string, reason?: string): Promise<ActionResponse<{ success: boolean, newStatus: string }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Session expirée : reconnectez-vous.' };
    if (!Permissions.cancelPayment(session.role)) return { success: false, error: "Seul un administrateur peut annuler un paiement." };
    const cleanReason = (reason || '').trim();
    if (cleanReason.length < PAYMENT_CANCEL_REASON_MIN_LENGTH) {
      return { success: false, error: `Indiquez le motif de l'annulation (${PAYMENT_CANCEL_REASON_MIN_LENGTH} caractères au moins).` };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Tenant introuvable' };
    const tf = buildTenantFilter(activeTenantId);
    const payment = db.prepare(`SELECT invoiceId, amount, reference FROM payments WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as (DbPayment & { reference?: string | null }) | undefined;
    if (!payment) return { success: false, error: 'Paiement introuvable ou déjà annulé.' };

    // Cohérence avec les remboursements : un remboursement d'avoir n'est dû que sur un trop-perçu (ADR-0093).
    // Si ce paiement le justifiait, l'annuler laisserait un remboursement sans contrepartie.
    const invoiceRow = db.prepare(`SELECT total FROM invoices WHERE id = ?${tf.sql}`).get(payment.invoiceId, ...tf.params) as { total: number } | undefined;
    if (invoiceRow) {
      const paidAfter = Math.round((db.prepare(`SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoiceId = ? AND id != ? AND deletedAt IS NULL${tf.sql}`).get(payment.invoiceId, id, ...tf.params) as { s: number }).s || 0);
      const credited = Math.round((db.prepare(`SELECT COALESCE(SUM(total), 0) AS s FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL${tf.sql}`).get(payment.invoiceId, ...tf.params) as { s: number }).s || 0);
      const refunded = Math.round((db.prepare(`SELECT COALESCE(SUM(amount), 0) AS s FROM ledger_entries WHERE linkedInvoiceId = ? AND type = 'OUT' AND category = 'Remboursement Avoir Client' AND deletedAt IS NULL${tf.sql}`).get(payment.invoiceId, ...tf.params) as { s: number }).s || 0);
      if (refunded > Math.max(0, paidAfter + credited - Math.round(invoiceRow.total))) {
        return { success: false, error: "Annulation impossible : un avoir de cette facture a déjà été remboursé au client sur la base de ce paiement." };
      }
    }

    const deleteResult = db.transaction(() => {
      db.prepare(`UPDATE payments SET deletedAt = datetime('now') WHERE id = ?${tf.sql}`).run(id, ...tf.params);

      // Sync deletion with ledger
      db.prepare(`UPDATE ledger_entries SET deletedAt = datetime('now') WHERE linkedPaymentId = ? AND tenant_id = ?`).run(id, activeTenantId);

      const inv = db.prepare('SELECT number FROM invoices WHERE id = ?').get(payment.invoiceId) as { number?: string } | undefined;
      const formattedAmt = new Intl.NumberFormat('fr-FR').format(Math.round(Number(payment.amount) || 0));
      logAudit('DELETE', 'payment', id, `Paiement annulé : ${formattedAmt} FCFA${payment.reference ? ` (${payment.reference})` : ''} sur facture ${inv?.number || payment.invoiceId} — motif : ${cleanReason}`, session.userId, session.name || session.username || null, activeTenantId);

      const newStatus = updateInvoiceStatus(payment.invoiceId, activeTenantId);
      return { success: true, newStatus };
    })();

    return { success: true, data: deleteResult };
  } catch (error) {
    console.error('[Action deletePayment] Error:', error);
    return { success: false, error: "Échec de l'annulation du paiement." };
  }
}

export async function getClientPaymentHistory(clientId: string, clientName?: string): Promise<ActionResponse<ClientPaymentHistoryRow[]>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId || null);

    // In our repository we check by both id and name for completeness
    const history = PaymentRepository.findPaymentsByClientId(clientId, clientName || '', activeTenantId || "");

    return { success: true, data: history };
  } catch (error) {
    console.error('[Action getClientPaymentHistory] Error:', error);
    return { success: false, error: 'Failed to fetch client payment history' };
  }
}

export async function getInvoicePaymentHistory(invoiceId: string): Promise<ActionResponse<InvoicePaymentHistoryRow[]>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId || null);
    const history = PaymentRepository.findPaymentsByInvoiceId(invoiceId, activeTenantId || "");

    return { success: true, data: history };
  } catch (error) {
    console.error('[Action getInvoicePaymentHistory] Error:', error);
    return { success: false, error: 'Failed to fetch invoice payment history' };
  }
}
