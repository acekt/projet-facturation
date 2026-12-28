"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { StockRepository, MANUAL_STOCK_MOVEMENT_TYPES } from '@/lib/repositories/StockRepository';
import { Permissions } from '@/lib/permissions';
import { getErrorMessage } from '@/lib/utils/action-error';

export async function getStockCatalog() {
  const session = await getSession();
  if (!session) return { success: false, error: 'Unauthorized' };
  // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
  if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

  try {
    const data = StockRepository.getStockCatalog(session.userId, session.tenantId);
    return { success: true, data };
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error, 'Le stock est momentanément indisponible.') };
  }
}

export async function getStockMovements(serviceId: string) {
  const session = await getSession();
  if (!session) return { success: false, error: 'Unauthorized' };
  // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
  if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

  try {
    const data = StockRepository.getStockMovements(serviceId, session.userId, session.tenantId);
    return { success: true, data };
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error, 'Le stock est momentanément indisponible.') };
  }
}

export async function getLowStockAlerts() {
  const session = await getSession();
  if (!session) return { success: false, error: 'Unauthorized' };
  // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
  if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

  try {
    const data = StockRepository.getLowStockAlerts(session.userId, session.tenantId);
    return { success: true, data };
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error, 'Le stock est momentanément indisponible.') };
  }
}

/**
 * Mouvement de stock MANUEL (page Stock) — entrée ou sortie, par un administrateur ou un opérateur
 * (règle du 2026-11-20, ADR-0090 amendement 1).
 * M08-002 : les mouvements documentaires (déduction par facture, réintégration par avoir)
 * ne sont jamais acceptés ici ; seuls les services Facture, Devis et Avoir les produisent.
 * Traçabilité : l'auteur est enregistré sur le mouvement (created_by) et au journal d'audit (M08-006).
 */
export async function recordStockMovement(data: { serviceId: string; type: 'INVENTORY_IN' | 'INVENTORY_OUT'; quantity: number; referenceDoc?: string; notes?: string; }) {
  const session = await getSession();
  if (!session || !session.userId) return { success: false, error: 'Unauthorized' };

  if (!Permissions.recordStockMovement(session.role)) {
    return { success: false, error: 'Vous n\'avez pas le droit d\'enregistrer un mouvement de stock.' };
  }

  if (!MANUAL_STOCK_MOVEMENT_TYPES.includes(data?.type)) {
    return { success: false, error: 'Seules les entrées et les sorties manuelles peuvent être saisies ici.' };
  }

  try {
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const result = StockRepository.recordStockMovement(
      { serviceId: data.serviceId, type: data.type, quantity: data.quantity, referenceDoc: data.referenceDoc, notes: data.notes },
      session.userId,
      activeTenantId
    );
    const label = data.type === 'INVENTORY_IN' ? 'Entrée' : 'Sortie';
    logAudit(
      'UPDATE',
      'service',
      data.serviceId,
      `${label} de stock manuelle : ${Math.round(Number(data.quantity) || 0)} (nouveau stock : ${result.newStock})${data.notes ? ` — ${data.notes}` : ''}`,
      session.userId,
      session.name || session.username || null,
      activeTenantId
    );
    return { success: true, data: result };
  } catch (error: unknown) {
    return { success: false, error: getErrorMessage(error, 'Le stock est momentanément indisponible.') };
  }
}
