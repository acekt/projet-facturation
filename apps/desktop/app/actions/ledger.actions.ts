"use server";

import { getSession } from '@/lib/api/auth';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { LedgerRepository, LedgerEntry, LedgerFacets, LedgerFilters, LedgerSummary } from '@/lib/repositories/LedgerRepository';
import type { ActionResponse } from '@/lib/types/api';
import { ledgerEntryCreateSchema, type LedgerEntryCreateRequest } from '@/lib/validations';
import { logAudit } from '@/lib/api/audit';
import { Permissions } from '@/lib/permissions';


export async function getLedgerEntriesAction(filters: Omit<LedgerFilters, 'tenantId'>): Promise<ActionResponse<LedgerEntry[]>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const entries = LedgerRepository.findAll({
      ...filters,
      tenantId: activeTenantId
    });

    return { success: true, data: entries };
  } catch (error) {
    console.error('[Action getLedgerEntriesAction] Error:', error);
    return { success: false, error: 'Les écritures n\'ont pas pu être chargées.' };
  }
}

export async function getLedgerProofImageAction(id: string): Promise<ActionResponse<string | null>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const proofImage = LedgerRepository.getProofImage(id, activeTenantId);
    return { success: true, data: proofImage };
  } catch (error) {
    console.error('[Action getLedgerProofImageAction] Error:', error);
    return { success: false, error: 'Le justificatif n\'a pas pu être chargé.' };
  }
}

export async function getLedgerSummaryAction(filters: Omit<LedgerFilters, 'tenantId'>): Promise<ActionResponse<LedgerSummary>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const summary = LedgerRepository.getSummary({
      ...filters,
      tenantId: activeTenantId
    });

    return { success: true, data: summary };
  } catch (error) {
    console.error('[Action getLedgerSummaryAction] Error:', error);
    return { success: false, error: 'Les totaux n\'ont pas pu être calculés.' };
  }
}

export async function getLedgerViewDataAction(
  filters: Omit<LedgerFilters, 'tenantId'>
): Promise<ActionResponse<{ entries: LedgerEntry[]; summary: LedgerSummary; facets: LedgerFacets }>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const fullFilters = {
      ...filters,
      tenantId: activeTenantId,
    };

    const entries = LedgerRepository.findAll(fullFilters);
    const summary = LedgerRepository.getSummary(fullFilters);

    return { success: true, data: { entries, summary, facets: LedgerRepository.getFacets(activeTenantId) } };
  } catch (error) {
    console.error('[Action getLedgerViewDataAction] Error:', error);
    return { success: false, error: 'Le livre des comptes n\'a pas pu être chargé.' };
  }
}

export async function createLedgerEntryAction(data: LedgerEntryCreateRequest): Promise<ActionResponse<LedgerEntry>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    if (!Permissions.createLedgerEntry(session.role)) return { success: false, error: 'Votre rôle ne permet pas d\'enregistrer une écriture.' };

    const validation = ledgerEntryCreateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const entry = LedgerRepository.create({
      ...(validation.data as any),
      tenant_id: activeTenantId,
      created_by: session.userId,
    });

    const formattedAmount = `${Math.round(entry.amount).toLocaleString('fr-FR')} FCFA`;
    const auditDetail = entry.type === 'OUT'
      ? `Dépense enregistrée : ${formattedAmount} (${entry.category})`
      : `Recette enregistrée : ${formattedAmount} (${entry.category})`;

    logAudit('CREATE', 'ledger_entry', entry.id, auditDetail, session.userId, session.name || session.username || null, activeTenantId);

    return { success: true, data: entry };
  } catch (error) {
    console.error('[Action createLedgerEntryAction] Error:', error);
    return { success: false, error: 'L\'écriture n\'a pas pu être enregistrée.' };
  }
}

export async function deleteLedgerEntryAction(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

    // Règle (2026-11-20, ADR-0090 amendement 1) : l'administrateur supprime toute écriture manuelle ;
    // l'opérateur ne supprime que les écritures manuelles qu'il a lui-même saisies. Une écriture liée
    // à une facture ou à un paiement ne se supprime jamais ici. Suppression logique, tracée au journal d'audit.
    if (!Permissions.deleteManualLedgerEntry(session.role, true)) {
      return { success: false, error: 'Vous n\'avez pas le droit de supprimer une écriture.' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    if (!activeTenantId) return { success: false, error: 'Organisation introuvable : reconnectez-vous.' };

    const entry = LedgerRepository.findById(id, activeTenantId);
    if (!entry) return { success: false, error: 'Écriture introuvable ou déjà supprimée.' };
    if (entry.linkedInvoiceId || entry.linkedPaymentId) {
      return { success: false, error: 'Cette écriture est liée à une facture ou à un paiement : elle se corrige depuis ce document.' };
    }
    if (!Permissions.deleteManualLedgerEntry(session.role, entry.created_by === session.userId)) {
      return { success: false, error: 'Vous ne pouvez supprimer que les écritures que vous avez saisies.' };
    }

    const success = LedgerRepository.softDelete(id, activeTenantId, session.userId, session.name || session.username || undefined);

    if (!success) {
        return { success: false, error: 'Écriture introuvable ou déjà supprimée.' };
    }

    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteLedgerEntryAction] Error:', error);
    return { success: false, error: 'L\'écriture n\'a pas pu être supprimée.' };
  }
}
