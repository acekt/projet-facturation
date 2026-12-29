"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { QuoteRepository } from '@/lib/repositories/QuoteRepository';
import { quoteSchema, quoteConvertSchema } from '@/lib/validations';
import { getTaxRates } from '@/lib/api/invoice-logic';
import { computeTotals } from '@/lib/math-logic';
import crypto from 'crypto';
import { getNextNumber, peekNextNumber } from '@/lib/api/numbering';
import { validateQuoteStatusTransition } from '@/lib/api/quote-logic';
import { QuoteService, QuoteServiceError } from '@/lib/services/QuoteService';
import { resolveValidLocalUserId, resolveValidServiceId } from '@/lib/services/InvoiceService';
import { licenseCreationRefusal } from '@/lib/api/license';
import { getErrorMessage } from '@/lib/utils/action-error';
import type { QuoteCreateRequest, QuoteResponse, QuoteItem, DbClient, DbQuoteItem } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';
import { Permissions, isDocumentOwner } from '@/lib/permissions';
import { isQuoteValidityExpired } from '@/lib/utils/quote-validity';
import { documentDatesError } from '@/lib/utils/iso-date';
import { quoteStatusLabel } from '@/lib/utils/document-status';

/**
 * Contrôle du client d'un devis (mission 09, lot 2) : il doit exister, ne pas être supprimé et être ACTIF.
 * Un devis pour un client inactif ne pourrait de toute façon pas être converti en facture.
 */
function checkQuoteClient(clientId: string, tf: { sql: string; params: unknown[] }): string | null {
  const client = db.prepare(`SELECT id, status FROM clients WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(clientId, ...tf.params) as { id: string; status?: string | null } | undefined;
  if (!client) return 'Client introuvable ou supprimé. Impossible de créer un devis pour ce client.';
  const status = String(client.status || '').toLowerCase();
  if (status === 'inactive' || status === 'inactif') {
    return "Ce client est actuellement inactif. Veuillez le réactiver dans la fiche Clients avant d'émettre un document.";
  }
  return null;
}

export async function getQuotes(): Promise<ActionResponse<QuoteResponse[]>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const quotes = QuoteRepository.findAll(session.userId, session.role, activeTenantId);

    const formattedQuotes: QuoteResponse[] = quotes.map((q): QuoteResponse => ({
      ...q,
      deletedAt: q.deletedAt ?? undefined,
      items: JSON.parse(q.items || '[]') as QuoteItem[],
    }));

    return { success: true, data: formattedQuotes };
  } catch (error) {
    console.error('[Action getQuotes] Error:', error);
    return { success: false, error: 'Failed to fetch quotes' };
  }
}

export async function getQuoteById(id: string): Promise<ActionResponse<QuoteResponse>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    // Mission 09, lot 5 (décision du 2026-11-24) : l'équipe voit tous les documents de l'organisation ; les écritures restent réservées à leur auteur (ou à l'administrateur).
    const quote = QuoteRepository.findById(id, undefined, undefined, activeTenantId);
    if (!quote) {
      return { success: false, error: 'Devis introuvable.' };
    }

    const items = db.prepare("SELECT * FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(id) as DbQuoteItem[];

    const response: QuoteResponse = {
      ...quote,
      deletedAt: quote.deletedAt ?? undefined,
      items: items.map((item): QuoteItem => ({
        id: item.id,
        quoteId: item.quoteId,
        serviceId: item.serviceId ?? undefined,
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        total: item.total,
      })),
    };

    return { success: true, data: response };
  } catch (error) {
    console.error('[Action getQuoteById] Error:', error);
    return { success: false, error: 'Failed to fetch quote' };
  }
}

/** Numéro que recevrait le prochain devis, sans le réserver (« N° prévisionnel » de l'éditeur, comme les factures). */
export async function getProvisionalQuoteNumber(): Promise<ActionResponse<string>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.createQuote(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };
    return { success: true, data: peekNextNumber('quote') };
  } catch (error) {
    return { success: false, error: getErrorMessage(error, 'Numéro prévisionnel indisponible') };
  }
}

export async function createQuote(data: QuoteCreateRequest): Promise<ActionResponse<{ id: string, number: string, items?: any[] }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    // Lot L3 (ADR-0100) : le role est deja relu en base par getSession (lot L2) ; une seule regle nommee.
    if (!Permissions.createQuote(session.role)) {
      return { success: false, error: 'Unauthorized: You do not have permission to create quotes' };
    }

    const validation = quoteSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const validData = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);

    const licenseRefusal = licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    const tf = buildTenantFilter(activeTenantId);

    const clientError = checkQuoteClient(validData.clientId, tf);
    if (clientError) return { success: false, error: clientError };

    // Mission 09, lot 5 : « Enregistrer Brouillon » crée un vrai brouillon (statut « draft »), au lieu de le garder
    // seulement sur le poste, où il était perdu à la réouverture de l'éditeur.
    const initialStatus = validData.status === 'draft' ? 'draft' : 'EN_ATTENTE';

    // Contrôle d'unicité stricte des prestations sur le document
    const seenServiceIds = new Map<string, number>();
    const seenDescriptions = new Map<string, number>();
    for (let i = 0; i < validData.items.length; i++) {
      const it = validData.items[i];
      const lineNum = i + 1;
      const rawSvcId = it.serviceId ? String(it.serviceId).trim() : null;
      const normDesc = it.description ? it.description.trim().toLowerCase() : "";

      if (rawSvcId) {
        if (seenServiceIds.has(rawSvcId)) {
          return {
            success: false,
            error: `Un même service ne peut pas être ajouté plusieurs fois sur le devis (Ligne ${lineNum} fait doublon avec Ligne ${seenServiceIds.get(rawSvcId)}). Veuillez regrouper la quantité sur une seule ligne.`,
          };
        }
        seenServiceIds.set(rawSvcId, lineNum);
      } else if (normDesc) {
        if (seenDescriptions.has(normDesc)) {
          return {
            success: false,
            error: `La prestation « ${it.description} » figure déjà sur la Ligne ${seenDescriptions.get(normDesc)}. Veuillez regrouper la quantité sur une seule ligne.`,
          };
        }
        seenDescriptions.set(normDesc, lineNum);
      }
    }

    const baseRates = getTaxRates();
    const rates = {
      cssRate: validData.applyCss === false ? 0 : (validData.applyCss === true ? (baseRates.cssRate || 1) : baseRates.cssRate),
      tpsRate: validData.applyTps === false ? 0 : (validData.applyTps === true ? (baseRates.tpsRate || 9.5) : baseRates.tpsRate),
      tvaRate: validData.applyTva === false ? 0 : (validData.applyTva === true ? (baseRates.tvaRate || 18) : baseRates.tvaRate),
    };
    const computed = computeTotals(validData.items as any, validData.discount, rates);
    const inconsistency =
      documentDatesError('devis', validData.date, validData.validUntil) ||
      (computed.discount > computed.subtotal ? 'La remise ne peut pas dépasser le total HT.' : null);
    if (inconsistency) return { success: false, error: inconsistency };
    const id = crypto.randomUUID();

    const insertQuoteTx = db.transaction((quoteItems: any[]) => {
      const number = getNextNumber('quote');

      const cleanClientEmail = validData.clientEmail && validData.clientEmail.trim() !== '' ? validData.clientEmail.trim() : null;
      const cleanValidUntil = validData.validUntil && validData.validUntil.trim() !== '' ? validData.validUntil.trim() : null;

      db.prepare(`
        INSERT INTO quotes (
          id, number, clientId, clientName, clientEmail, date,
          subtotal, discount, taxBase, tvaAmount, tpsAmount, cssAmount,
          total, notes, subject, validUntil, status, created_by, tenant_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id, number, validData.clientId, validData.clientName, cleanClientEmail, validData.date,
        computed.subtotal, computed.discount, computed.taxBase, computed.tvaAmount, computed.tpsAmount, computed.cssAmount,
        computed.total, validData.notes ?? null, validData.subject ?? null, cleanValidUntil, initialStatus, resolveValidLocalUserId(db, session.userId) || session.userId, activeTenantId
      );

      const insertItemStmt = db.prepare(`
        INSERT INTO quote_items (id, quoteId, serviceId, description, quantity, unitPrice, total, tenant_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const item of quoteItems) {
        const svcId = resolveValidServiceId(db, item.serviceId);
        insertItemStmt.run(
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

      logAudit('CREATE', 'quote', id, `Nouveau devis créé: ${number}`, session.userId, session.name || session.username || null, activeTenantId);
      return {
        id,
        number,
        clientId: validData.clientId,
        clientName: validData.clientName,
        clientEmail: cleanClientEmail,
        date: validData.date,
        validUntil: cleanValidUntil,
        subtotal: computed.subtotal,
        discount: computed.discount,
        taxBase: computed.taxBase,
        tvaAmount: computed.tvaAmount,
        tpsAmount: computed.tpsAmount,
        cssAmount: computed.cssAmount,
        total: computed.total,
        status: initialStatus,
        notes: validData.notes ?? null,
        subject: validData.subject ?? null,
        items: validData.items.map((it: any) => ({
          ...it,
          quantity: Number(it.quantity) || 1,
          unitPrice: Math.round(Number(it.unitPrice) || 0),
          total: Math.round((Number(it.quantity) || 1) * (Number(it.unitPrice) || 0)),
        })),
      };
    });

    const result = insertQuoteTx(validData.items);
    return { success: true, data: result };
  } catch (error) {
    console.error('[Action createQuote] Error:', error);
    return { success: false, error: 'Failed to create quote' };
  }
}

export async function updateQuote(id: string, data: QuoteCreateRequest): Promise<ActionResponse<{ id: string, number?: string, items?: any[] }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    // E1/E2 : devis cherché dans l'organisation, puis règle manageOwnQuote (administrateur, ou auteur) appliquée
    // explicitement ; un rôle vide, NULL, inconnu ou hérité est refusé, même sur son propre devis.
    const existingQuote = QuoteRepository.findWithStatus(id, undefined, undefined, activeTenantId);
    if (!existingQuote || existingQuote.deletedAt !== null) {
      return { success: false, error: 'Quote not found' };
    }
    if (!Permissions.manageOwnQuote(session.role, isDocumentOwner(existingQuote.created_by, session.userId))) {
      return { success: false, error: 'Forbidden: You can only update your own quotes' };
    }

    const licenseRefusal = licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    if (existingQuote.status === 'CONVERTI') {
      return { success: false, error: 'Impossible de modifier un devis déjà converti en facture.' };
    }

    const validation = quoteSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const validData = validation.data;

    // Mission 09, lot 2 : même contrôle du client qu'à la création (existant, non supprimé, actif).
    const clientError = checkQuoteClient(validData.clientId, buildTenantFilter(activeTenantId));
    if (clientError) return { success: false, error: clientError };

    // Mission 09, lot 5 : un brouillon devient « En attente » quand on le génère ; les autres statuts ne changent pas
    // par une simple modification (envoyé, refusé et converti suivent leurs propres actions).
    // ADR-0106 : un devis enregistré « expiré » dont on prolonge la validité redevient « En attente » ; sans cela il
    // restait expiré à vie, alors que la fiche invite à changer la date pour le relancer.
    const currentQuoteStatus = String(existingQuote.status || '').toUpperCase();
    const leavesDraft = currentQuoteStatus === 'DRAFT' && validData.status === 'EN_ATTENTE';
    const isRevived = (currentQuoteStatus === 'EXPIRED' || currentQuoteStatus === 'EXPIRE') && !isQuoteValidityExpired(validData.validUntil);
    const nextQuoteStatus = leavesDraft || isRevived ? 'EN_ATTENTE' : existingQuote.status;

    // Contrôle d'unicité stricte des prestations sur le document
    const seenServiceIds = new Map<string, number>();
    const seenDescriptions = new Map<string, number>();
    for (let i = 0; i < validData.items.length; i++) {
      const it = validData.items[i];
      const lineNum = i + 1;
      const rawSvcId = it.serviceId ? String(it.serviceId).trim() : null;
      const normDesc = it.description ? it.description.trim().toLowerCase() : "";

      if (rawSvcId) {
        if (seenServiceIds.has(rawSvcId)) {
          return {
            success: false,
            error: `Un même service ne peut pas être ajouté plusieurs fois sur le devis (Ligne ${lineNum} fait doublon avec Ligne ${seenServiceIds.get(rawSvcId)}). Veuillez regrouper la quantité sur une seule ligne.`,
          };
        }
        seenServiceIds.set(rawSvcId, lineNum);
      } else if (normDesc) {
        if (seenDescriptions.has(normDesc)) {
          return {
            success: false,
            error: `La prestation « ${it.description} » figure déjà sur la Ligne ${seenDescriptions.get(normDesc)}. Veuillez regrouper la quantité sur une seule ligne.`,
          };
        }
        seenDescriptions.set(normDesc, lineNum);
      }
    }
    const baseRates = getTaxRates();
    const rates = {
      cssRate: validData.applyCss === false ? 0 : (validData.applyCss === true ? (baseRates.cssRate || 1) : baseRates.cssRate),
      tpsRate: validData.applyTps === false ? 0 : (validData.applyTps === true ? (baseRates.tpsRate || 9.5) : baseRates.tpsRate),
      tvaRate: validData.applyTva === false ? 0 : (validData.applyTva === true ? (baseRates.tvaRate || 18) : baseRates.tvaRate),
    };
    const computed = computeTotals(validData.items as any, validData.discount, rates);
    const inconsistency =
      documentDatesError('devis', validData.date, validData.validUntil) ||
      (computed.discount > computed.subtotal ? 'La remise ne peut pas dépasser le total HT.' : null);
    if (inconsistency) return { success: false, error: inconsistency };

    const updateQuoteTx = db.transaction((quoteItems: any[]) => {
      const cleanClientEmail = validData.clientEmail && validData.clientEmail.trim() !== '' ? validData.clientEmail.trim() : null;
      const cleanValidUntil = validData.validUntil && validData.validUntil.trim() !== '' ? validData.validUntil.trim() : null;

      db.prepare(`
        UPDATE quotes
        SET clientId = ?, clientName = ?, clientEmail = ?, date = ?,
            subtotal = ?, discount = ?, taxBase = ?, tvaAmount = ?, tpsAmount = ?, cssAmount = ?,
            total = ?, notes = ?, subject = ?, validUntil = ?, status = ?
        WHERE id = ?
      `).run(
        validData.clientId, validData.clientName, cleanClientEmail, validData.date,
        computed.subtotal, computed.discount, computed.taxBase, computed.tvaAmount, computed.tpsAmount, computed.cssAmount,
        computed.total, validData.notes ?? null, validData.subject ?? null, cleanValidUntil, nextQuoteStatus, id
      );

      // Diff par ID avec soft delete (Plan Correctif A2 / D2)
      const quoteItemsCols = db.prepare("PRAGMA table_info(quote_items)").all() as Array<{ name: string }>;
      const hasDeletedAt = quoteItemsCols.some((c) => c.name === 'deletedAt');
      const existingItems = hasDeletedAt
        ? (db.prepare("SELECT id FROM quote_items WHERE quoteId = ? AND (deletedAt IS NULL OR deletedAt = '')").all(id) as Array<{ id: string }>)
        : (db.prepare("SELECT id FROM quote_items WHERE quoteId = ?").all(id) as Array<{ id: string }>);
      const existingIds = new Set(existingItems.map((it) => it.id));
      const updatedIds = new Set<string>();

      const updateItemStmt = db.prepare(`
        UPDATE quote_items
        SET serviceId = ?, description = ?, quantity = ?, unitPrice = ?, total = ?
        WHERE id = ? AND quoteId = ?
      `);
      const insertItemStmt = db.prepare(`
        INSERT INTO quote_items (id, quoteId, serviceId, description, quantity, unitPrice, total, tenant_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);

      for (const item of quoteItems) {
        const itemId = item.id && existingIds.has(item.id) ? item.id : null;
        const svcId = resolveValidServiceId(db, item.serviceId);
        if (itemId) {
          updateItemStmt.run(svcId, item.description, item.quantity, Math.round(item.unitPrice), Math.round(item.quantity * item.unitPrice), itemId, id);
          updatedIds.add(itemId);
        } else {
          const newId = crypto.randomUUID();
          insertItemStmt.run(newId, id, svcId, item.description, item.quantity, Math.round(item.unitPrice), Math.round(item.quantity * item.unitPrice), activeTenantId);
          updatedIds.add(newId);
        }
      }

      // Soft delete des lignes retirées (ou fallback physique si table legacy sans deletedAt)
      const toDeleteIds = existingItems.map((it) => it.id).filter((itId) => !updatedIds.has(itId));
      if (toDeleteIds.length > 0) {
        if (hasDeletedAt) {
          const softDeleteItemStmt = db.prepare(`
            UPDATE quote_items
            SET deletedAt = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ? AND quoteId = ?
          `);
          for (const delId of toDeleteIds) {
            softDeleteItemStmt.run(delId, id);
          }
        } else {
          const hardDeleteStmt = db.prepare(`DELETE FROM quote_items WHERE id = ? AND quoteId = ?`);
          for (const delId of toDeleteIds) {
            hardDeleteStmt.run(delId, id);
          }
        }
      }

      logAudit('UPDATE', 'quote', id, `Devis modifié: ${existingQuote.number || id}`, session.userId, session.name || session.username || null, activeTenantId);
      return { id, number: existingQuote.number, items: validData.items };
    });

    const result = updateQuoteTx(validData.items);
    return { success: true, data: result };
  } catch (error) {
    console.error('[Action updateQuote] Error:', error);
    return { success: false, error: 'Failed to update quote' };
  }
}

export async function deleteQuote(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.deleteQuote(session.role)) return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const quote = QuoteRepository.findWithStatus(id, session.userId, session.role, activeTenantId);
    if (!quote || quote.deletedAt !== null) {
      const existsInTenant = QuoteRepository.findWithStatus(id, undefined, undefined, activeTenantId);
      if (existsInTenant && existsInTenant.deletedAt === null) return { success: false, error: 'Forbidden: You can only delete your own quotes' };
      return { success: false, error: 'Quote not found' };
    }

    if (quote.status === 'CONVERTI') {
      return { success: false, error: 'Impossible de supprimer un devis déjà converti en facture.' };
    }

    QuoteRepository.softDelete(id, session.userId, session.role, activeTenantId);
    logAudit('DELETE', 'quote', id, `Devis supprimé: ${quote.number || id}`, session.userId, session.name || session.username || null, activeTenantId);
    
    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteQuote] Error:', error);
    return { success: false, error: 'Failed to delete quote' };
  }
}

export async function updateQuoteStatus(id: string, status: string): Promise<ActionResponse<{ status: string }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    // E1/E2 : changer le statut (envoyé, refusé…) relève de manageOwnQuote (administrateur, ou auteur du devis),
    // et non plus du simple droit de consultation ; un rôle non reconnu est refusé.
    const quote = QuoteRepository.findWithStatus(id, undefined, undefined, activeTenantId);
    if (!quote || quote.deletedAt !== null) {
      return { success: false, error: 'Quote not found' };
    }
    if (!Permissions.manageOwnQuote(session.role, isDocumentOwner(quote.created_by, session.userId))) {
      return { success: false, error: 'Forbidden: You can only update your own quotes' };
    }

    if (!status) return { success: false, error: 'Statut requis' };

    if (!validateQuoteStatusTransition(quote.status, status)) {
      return { success: false, error: `Ce devis est « ${quoteStatusLabel(quote)} » : il ne peut pas passer à « ${quoteStatusLabel({ status, validUntil: quote.validUntil })} ».` };
    }

    QuoteRepository.updateStatus(id, status, session.userId, session.role, activeTenantId);
    logAudit('UPDATE', 'quote', id, `Changement de statut devis: ${quote.number || id} (${quoteStatusLabel(quote)} → ${quoteStatusLabel({ status, validUntil: quote.validUntil })})`, session.userId, session.name || session.username || null, activeTenantId);

    return { success: true, data: { status } };
  } catch (error) {
    console.error('[Action updateQuoteStatus] Error:', error);
    return { success: false, error: 'Failed to update quote status' };
  }
}

export async function convertQuoteToInvoice(quoteId: string): Promise<ActionResponse<import('@/lib/types/api').QuoteConvertResponse>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    // La propriete du devis est verifiee par QuoteService (regle manageOwnQuote).
    if (!Permissions.createInvoice(session.role)) return { success: false, error: 'Unauthorized: Only Users and Admins can convert quotes' };

    const validation = quoteConvertSchema.safeParse({ quoteId });
    if (!validation.success) {
      return { success: false, error: 'Invalid request payload' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);

    const licenseRefusal = licenseCreationRefusal(activeTenantId);
    if (licenseRefusal) return { success: false, error: licenseRefusal };

    try {
      const response = QuoteService.convertToInvoice(quoteId, session.userId, session.role, activeTenantId);
      return { success: true, data: response };
    } catch (error: unknown) {
      if (error instanceof QuoteServiceError) {
        return { success: false, error: error.message };
      }
      return { success: false, error: getErrorMessage(error, 'Échec de conversion du devis en facture') };
    }
  } catch (error) {
    console.error('[Action convertQuoteToInvoice] Error:', error);
    return { success: false, error: 'Failed to convert quote to invoice' };
  }
}
