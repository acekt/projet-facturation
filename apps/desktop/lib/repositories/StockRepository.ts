import db from '@/lib/db';
import crypto from 'crypto';
import { resolveActiveTenantId, buildTenantFilter } from '@/lib/api/tenant';

export interface StockMovement {
  id: string;
  tenant_id: string;
  serviceId: string;
  type: 'INVENTORY_IN' | 'INVENTORY_OUT' | 'INVOICE_DEDUCTION' | 'CREDIT_NOTE_RESTOCK';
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
    return db.prepare(`SELECT * FROM stock_movements WHERE serviceId = ? AND deletedAt IS NULL${tf.sql} ORDER BY datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC`).all(serviceId, ...tf.params);
  },

  getLowStockAlerts(userId: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);
    return db.prepare(`SELECT * FROM services WHERE trackStock = 1 AND stockQuantity <= minStockAlert AND deletedAt IS NULL${tf.sql} ORDER BY stockQuantity ASC`).all(...tf.params);
  },

  recordStockMovement(
    data: {
      serviceId: string;
      type: 'INVENTORY_IN' | 'INVENTORY_OUT' | 'INVOICE_DEDUCTION' | 'CREDIT_NOTE_RESTOCK';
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

    const service = db.prepare('SELECT name, stockItemName, stockQuantity, trackStock FROM services WHERE id = ? AND tenant_id = ?').get(data.serviceId, activeTenantId) as { name: string; stockItemName?: string | null; stockQuantity: number; trackStock: number };

    if (!service) {
      throw new Error('Service not found');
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
          `Stock insuffisant pour « ${itemLabel} » : quantité demandée (${qty}) > stock disponible (${previousStock}).`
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

    return { success: true, id, newStock };
  }
};
