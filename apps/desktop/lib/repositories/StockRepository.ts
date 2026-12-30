import db from '@/lib/db';
import crypto from 'crypto';
import { resolveActiveTenantId, buildTenantFilter } from '@/lib/api/tenant';
import { getStockItemName } from '@/lib/utils/stock-item';
import { plural } from '@/lib/utils/french';

export type StockMovementType = 'INVENTORY_IN' | 'INVENTORY_OUT' | 'INVOICE_DEDUCTION' | 'CREDIT_NOTE_RESTOCK';

/** Mouvements saisis à la main (page Stock) : seuls autorisés depuis l'action serveur (M08-002). */
export const MANUAL_STOCK_MOVEMENT_TYPES: readonly StockMovementType[] = ['INVENTORY_IN', 'INVENTORY_OUT'];

/** Tous les types connus ; les deux types documentaires ne sont produits que par les services Facture, Devis et Avoir. */
const KNOWN_STOCK_MOVEMENT_TYPES: readonly StockMovementType[] = ['INVENTORY_IN', 'INVENTORY_OUT', 'INVOICE_DEDUCTION', 'CREDIT_NOTE_RESTOCK'];

export interface StockMovement {
  id: string;
  tenant_id: string;
  serviceId: string;
  type: StockMovementType;
  quantity: number;
  previousStock: number;
  newStock: number;
  referenceDoc?: string;
  notes?: string;
  created_by?: string;
  createdAt: string;
  updatedAt: string;
}

export const StockRepository = {
  getStockCatalog(userId: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);
    return db.prepare(`SELECT * FROM services WHERE trackStock = 1 AND deletedAt IS NULL${tf.sql} ORDER BY name ASC`).all(...tf.params);
  },

  getStockMovements(serviceId: string, userId: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);
    // Traçabilité : nom de l'auteur de chaque mouvement (lecture seule).
    return db.prepare(`SELECT stock_movements.*, (SELECT COALESCE(NULLIF(TRIM(u.name), ''), u.username) FROM users u WHERE u.id = stock_movements.created_by) AS createdByName FROM stock_movements WHERE serviceId = ? AND deletedAt IS NULL${tf.sql} ORDER BY datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC`).all(serviceId, ...tf.params);
  },

  /** Derniers mouvements de l'entreprise, tous articles confondus, avec l'article et l'auteur (lecture seule). */
  getRecentStockMovements(limit: number, userId: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);
    return db.prepare(`SELECT stock_movements.*, (SELECT COALESCE(NULLIF(TRIM(u.name), ''), u.username) FROM users u WHERE u.id = stock_movements.created_by) AS createdByName, (SELECT s.name FROM services s WHERE s.id = stock_movements.serviceId) AS serviceName, (SELECT s.stockItemName FROM services s WHERE s.id = stock_movements.serviceId) AS stockItemName FROM stock_movements WHERE deletedAt IS NULL${tf.sql} ORDER BY datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC LIMIT ?`).all(...tf.params, limit);
  },

  getLowStockAlerts(userId: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);
    return db.prepare(`SELECT * FROM services WHERE trackStock = 1 AND stockQuantity <= minStockAlert AND deletedAt IS NULL${tf.sql} ORDER BY stockQuantity ASC`).all(...tf.params);
  },

  recordStockMovement(
    data: {
      serviceId: string;
      type: StockMovementType;
      quantity: number;
      referenceDoc?: string;
      notes?: string;
    },
    userId: string,
    tenantId?: string | null
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    if (!activeTenantId) {
       throw new Error('Tenant ID is required to record stock movement');
    }

    // M08-009 : un type inconnu n'est jamais enregistré.
    if (!KNOWN_STOCK_MOVEMENT_TYPES.includes(data.type)) {
      throw new Error('Type de mouvement de stock inconnu.');
    }

    const service = db.prepare('SELECT name, stockItemName, stockQuantity, trackStock, deletedAt FROM services WHERE id = ? AND tenant_id = ?').get(data.serviceId, activeTenantId) as { name: string; stockItemName?: string | null; stockQuantity: number; trackStock: number; deletedAt?: string | null };

    if (!service) {
      throw new Error('Service not found');
    }

    // M08-010 : aucun mouvement MANUEL sur un article supprimé. Les mouvements documentaires
    // (facture d'un devis antérieur, avoir) restent possibles pour garder le stock cohérent.
    if (service.deletedAt && MANUAL_STOCK_MOVEMENT_TYPES.includes(data.type)) {
      throw new Error('Cet article a été supprimé : aucun mouvement de stock manuel n\'est possible.');
    }

    if (service.trackStock !== 1) {
      throw new Error('This service does not track stock');
    }

    const qty = Math.round(Number(data.quantity) || 0);
    if (qty <= 0) {
      throw new Error('La quantité doit être supérieure à zéro.');
    }

    const previousStock = Number(service.stockQuantity) || 0;
    let newStock = previousStock;

    if (data.type === 'INVENTORY_IN' || data.type === 'CREDIT_NOTE_RESTOCK') {
      newStock += qty;
    } else if (data.type === 'INVENTORY_OUT' || data.type === 'INVOICE_DEDUCTION') {
      if (qty > previousStock) {
        const itemLabel = service.stockItemName || service.name;
        throw new Error(
          `Stock insuffisant pour « ${itemLabel} » : ${qty} demandé${plural(qty)}, ${previousStock} en stock.`
        );
      }
      newStock -= qty;
    }

    const id = crypto.randomUUID();
    const nowIso = new Date().toISOString();

    db.transaction(() => {
      db.prepare('UPDATE services SET stockQuantity = ?, updated_at = ? WHERE id = ? AND tenant_id = ?').run(newStock, nowIso, data.serviceId, activeTenantId);
      db.prepare(`
        INSERT INTO stock_movements (id, tenant_id, serviceId, type, quantity, previousStock, newStock, referenceDoc, notes, created_by, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, activeTenantId, data.serviceId, data.type, qty, previousStock, newStock, data.referenceDoc || null, data.notes || null, userId, nowIso, nowIso);
    })();

    return { success: true, id, newStock, itemName: getStockItemName(service) };
  }
};
