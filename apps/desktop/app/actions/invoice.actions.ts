"use server";

import { InvoiceService, InvoiceServiceError, assertInvoiceDateChronology } from '@/lib/services/InvoiceService';
import { CreditNoteService, CreditNoteServiceError, buildCancellationCreditNotePlan } from '@/lib/services/CreditNoteService';
import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { INVOICE_STATUS } from '@/lib/constants';
import db from '@/lib/db';
import { InvoiceRepository } from '@/lib/repositories/InvoiceRepository';
import { invoiceSchema, invoiceUpdateDraftSchema } from '@/lib/validations';
import crypto from 'crypto';
import { peekNextNumber } from '@/lib/api/numbering';
import { licenseCreationRefusal } from '@/lib/api/license';
import { getErrorMessage } from '@/lib/utils/action-error';
import { Permissions, isDocumentOwner, isRecognizedRole } from '@/lib/permissions';
import type {
  InvoiceResponse,
  InvoiceItem,
  PaymentResponse,
  InvoiceCreateRequest,
  DbInvoiceItem,
} from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';

export async function getInvoices(): Promise<ActionResponse<InvoiceResponse[]>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const invoices = InvoiceRepository.findAll(session.userId, session.role, activeTenantId);

    const formattedInvoices: InvoiceResponse[] = invoices.map((i): InvoiceResponse => ({
      ...i,
      items: JSON.parse(i.items || '[]') as InvoiceItem[],
      payments: JSON.parse(i.payments || '[]') as PaymentResponse[],
    }));

    return { success: true, data: formattedInvoices };
  } catch (error) {
    console.error('[Action getInvoices] Error:', error);
    return { success: false, error: 'Failed to fetch invoices' };
  }
}

export async function getInvoiceById(id: string): Promise<ActionResponse<InvoiceResponse>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    const invoice = InvoiceRepository.findById(id, undefined, undefined, activeTenantId);
    if (!invoice) {
      return { success: false, error: 'Facture introuvable.' };
    }

    const items = db.prepare("SELECT * FROM invoice_items WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(id) as DbInvoiceItem[];
    const payments = db.prepare('SELECT * FROM payments WHERE invoiceId = ? AND deletedAt IS NULL').all(id) as Array<{
        id: string;
        invoiceId: string;
        amount: number;
        paymentMethod: string;
        date: string;
        reference?: string;
        createdAt: string;
        deletedAt?: string;
    }>;

    const response: InvoiceResponse = {
      ...invoice,
      items: items.map((item): InvoiceItem => ({
        id: item.id,
        invoiceId: item.invoiceId,
        serviceId: item.serviceId ?? undefined,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      })),
      payments: payments.map((payment): PaymentResponse => ({
        id: payment.id,
        invoiceId: payment.invoiceId,
        amount: payment.amount,
        paymentMethod: payment.paymentMethod,
        date: payment.date,
        reference: payment.reference,
        createdAt: payment.createdAt,
        deletedAt: payment.deletedAt,
      })),
    };

    return { success: true, data: response };
  } catch (error) {
    console.error('[Action getInvoiceById] Error:', error);
    return { success: false, error: 'Failed to fetch invoice' };
  }
}

/**
 * Numéro que recevra la prochaine facture émise à cette date, sans le réserver (ADR-0102).
 * L'éditeur l'affiche comme « N° prévisionnel » : il tient compte des numéros déjà pris, y compris sur des
 * factures supprimées, que la liste du poste ne contient pas.
 * Une date qui serait refusée à l'émission (future, ou antérieure à la dernière facture émise) est signalée tout de
 * suite, sous le champ (ADR-0106) ; `draftId` est le brouillon en cours de modification.
 */
export async function getProvisionalInvoiceNumber(date?: string | null, draftId?: string | null): Promise<ActionResponse<string>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.createInvoice(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };
    const safeDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
    if (safeDate) assertInvoiceDateChronology(safeDate, resolveActiveTenantId(session.userId, session.tenantId), draftId || undefined);
    return { success: true, data: peekNextNumber('invoice', safeDate) };
  } catch (error) {
    return { success: false, error: getErrorMessage(error, 'Numéro prévisionnel indisponible') };
  }
}

export async function createInvoice(data: InvoiceCreateRequest): Promise<ActionResponse<InvoiceResponse>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.createInvoice(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const validation = invoiceSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const validData = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);

    const licenseRefusal = licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    try {
      const result = InvoiceService.createInvoice(validData, session.userId, session.role, activeTenantId);
      // Le journal distingue un brouillon (sans valeur comptable) d'une facture émise (ADR-0106).
      const createdDetails = result.status === INVOICE_STATUS.DRAFT ? `Brouillon de facture créé: ${result.number}` : `Facture émise: ${result.number}`;
      logAudit('CREATE', 'invoice', result.id, createdDetails, session.userId, session.name || session.username || null, activeTenantId);
      return { success: true, data: result as unknown as InvoiceResponse };
    } catch (error: unknown) {
      if (error instanceof InvoiceServiceError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: getErrorMessage(error, 'Échec de création de la facture') };
    }
  } catch (error) {
    console.error('[Action createInvoice] Error:', error);
    return { success: false, error: 'Failed to create invoice' };
  }
}

export async function updateInvoice(id: string, data: InvoiceCreateRequest): Promise<ActionResponse<InvoiceResponse>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    const validation = invoiceUpdateDraftSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const validData = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);

    // Un brouillon repris peut être émis : même refus que pour une facture neuve.
    const licenseRefusal = licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    try {
      const result = InvoiceService.updateDraftInvoice(id, validData, session.userId, session.role, activeTenantId);
      const updatedDetails = result.status === INVOICE_STATUS.DRAFT ? `Brouillon de facture modifié: ${result.number}` : `Facture émise à partir d'un brouillon: ${result.number}`;
      logAudit('UPDATE', 'invoice', id, updatedDetails, session.userId, session.name || session.username || null, activeTenantId);
      return await getInvoiceById(id);
    } catch (error: unknown) {
      if (error instanceof InvoiceServiceError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: getErrorMessage(error, 'Échec de mise à jour de la facture') };
    }
  } catch (error) {
    console.error('[Action updateInvoice] Error:', error);
    return { success: false, error: 'Failed to update invoice' };
  }
}

export async function deleteInvoice(id: string, deleteQuote: boolean = false): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Session expirée : reconnectez-vous.' };
    // E1 : un rôle vide, NULL, inconnu ou hérité n'a aucun droit sur les factures.
    if (!isRecognizedRole(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const invoice = InvoiceRepository.findById(id, session.userId, session.role, activeTenantId);
    if (!invoice) {
      const existsInTenant = InvoiceRepository.findById(id, undefined, undefined, activeTenantId);
      if (existsInTenant) return { success: false, error: "Action refusée : cette facture a été créée par un autre utilisateur." };
      return { success: false, error: 'Facture introuvable.' };
    }

    const statusUpper = String(invoice.status || '').toUpperCase();
    const isDraft = statusUpper === 'DRAFT' || statusUpper === 'BROUILLON';

    // Mission 09, lot 4 : droits lus dans la table commune (lib/permissions.ts), identiques à l'écran.
    //  - brouillon : l'administrateur ou l'auteur (décision du 2026-11-24) ;
    //  - facture émise : annulation par avoir réservée à l'administrateur.
    const isOwner = isDocumentOwner(invoice.created_by, session.userId);
    if (isDraft && !Permissions.deleteDraftInvoice(session.role, isOwner)) {
      return { success: false, error: "Seul l'auteur du brouillon ou un administrateur peut le supprimer." };
    }
    if (!isDraft && !Permissions.cancelIssuedInvoice(session.role)) {
      return { success: false, error: "Seul un administrateur peut annuler une facture émise." };
    }
    if (statusUpper === 'CANCELLED' || statusUpper === 'ANNULEE') {
      return { success: false, error: 'Cette facture est déjà annulée.' };
    }
    // E1 : supprimer le devis d'origine est l'action deleteQuote (administrateur). Le paramètre `deleteQuote` fourni
    // par le client ne permet pas de la contourner en passant par la suppression d'un brouillon.
    if (deleteQuote && invoice.quoteId && !Permissions.deleteQuote(session.role)) {
      return { success: false, error: "Seul un administrateur peut supprimer le devis d'origine." };
    }
    // Annuler une facture émise émet un avoir ; supprimer un brouillon n'émet rien et reste permis.
    const licenseRefusal = isDraft ? null : licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    const deleteTx = db.transaction((): ActionResponse<boolean> => {
      if (isDraft) {
        // Brouillon : aucun stock n'a été déduit et le document n'a pas été émis.
        // Suppression logique simple, sans avoir (aucun numéro d'avoir consommé).
        const result = InvoiceRepository.softDelete(id, session.userId, session.role, activeTenantId);
        if (result.changes === 0) {
          return { success: false, error: 'Facture introuvable ou action non autorisée.' };
        }
      } else {
        // Facture émise : ANNULATION, jamais suppression (M08-013).
        const paid = db.prepare('SELECT COALESCE(SUM(amount), 0) AS s FROM payments WHERE invoiceId = ? AND deletedAt IS NULL').get(id) as { s: number };
        if (Math.round(Number(paid?.s) || 0) > 0) {
          return { success: false, error: 'Cette facture a déjà reçu des paiements : supprimez d\'abord les paiements ou émettez un avoir.' };
        }

        // Avoir qui neutralise le reste de la facture, stock réintégré pour les articles déduits (M08-012, M08-014).
        const plan = buildCancellationCreditNotePlan(invoice, activeTenantId);
        if (plan) {
          CreditNoteService.createCreditNote(
            {
              invoiceId: invoice.id,
              reason: `Annulation de facture ${invoice.number}`,
              items: plan.items,
            },
            session.userId,
            activeTenantId,
            { overrideTotals: plan.totals }
          );
        }

        const result = InvoiceRepository.cancel(id, session.userId, session.role, activeTenantId);
        if (result.changes === 0) {
          return { success: false, error: 'Facture introuvable ou action non autorisée.' };
        }
      }

      if (invoice.quoteId) {
        db.prepare("UPDATE quotes SET status = 'EN_ATTENTE' WHERE id = ?").run(invoice.quoteId);

        if (deleteQuote) {
          db.prepare("UPDATE quotes SET deletedAt = datetime('now') WHERE id = ?").run(invoice.quoteId);
        }
      }

      logAudit(
        'DELETE',
        'invoice',
        id,
        isDraft ? `Brouillon de facture supprimé: ${invoice.number || id}` : `Facture annulée par avoir: ${invoice.number || id}`,
        session.userId,
        session.name || session.username || null,
        activeTenantId
      );

      return { success: true, data: true };
    });

    return deleteTx();
  } catch (error) {
    console.error('[Action deleteInvoice] Error:', error);
    if (error instanceof CreditNoteServiceError) {
      return { success: false, error: `Annulation impossible : ${error.message}` };
    }
    return { success: false, error: 'Failed to delete invoice' };
  }
}
