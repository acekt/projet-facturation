"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { serviceSchema, serviceUpdateSchema } from '@/lib/validations';
import crypto from 'crypto';
import type { ServiceCreateRequest, ServiceUpdateRequest, DbService } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';

function derivePhysicalStockName(serviceName: string, explicitStockName?: string | null): string | null {
  if (explicitStockName && explicitStockName.trim() !== '') {
    return explicitStockName.trim();
  }
  if (!serviceName) return null;
  const cleaned = serviceName
    .trim()
    .replace(/^(achat\s+et\s+installation\s+d['’]|achat\s+et\s+installation\s+de\s+|achat\s+d['’]|achat\s+de\s+|achat\s+|fourniture\s+et\s+pose\s+d['’]|fourniture\s+et\s+pose\s+de\s+|fourniture\s+d['’]|fourniture\s+de\s+|vente\s+d['’]|vente\s+de\s+)/i, '')
    .trim();
  if (!cleaned) return serviceName.trim();
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export async function getServices(): Promise<ActionResponse<DbService[]>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const sql = `SELECT * FROM services WHERE deletedAt IS NULL${tf.sql} ORDER BY name ASC`;
    const services = db.prepare(sql).all(...tf.params) as DbService[];
    return { success: true, data: services };
  } catch (error) {
    console.error('[Action getServices] Error:', error);
    return { success: false, error: 'Failed to fetch services' };
  }
}

export async function getServiceById(id: string): Promise<ActionResponse<DbService>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const service = db.prepare(`SELECT * FROM services WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbService | undefined;
    if (!service) return { success: false, error: 'Service not found' };

    return { success: true, data: service };
  } catch (error) {
    console.error('[Action getServiceById] Error:', error);
    return { success: false, error: 'Failed to fetch service' };
  }
}

export async function createService(data: ServiceCreateRequest): Promise<ActionResponse<DbService>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (session.role !== 'admin') return { success: false, error: 'Forbidden' };

    const validation = serviceSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const valData = validation.data as any;
    const { name, description, category, unitPrice, trackStock, stockItemName, stockQuantity, minStockAlert, unit } = valData;
    const resolvedStockItemName = trackStock
      ? derivePhysicalStockName(name, stockItemName)
      : stockItemName
      ? stockItemName.trim()
      : null;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);

    if (name && name.trim() !== '') {
      const duplicate = db.prepare(`SELECT id FROM services WHERE lower(trim(name)) = lower(trim(?)) AND deletedAt IS NULL${tf.sql}`).get(name.trim(), ...tf.params);
      if (duplicate) return { success: false, error: 'Un service avec ce nom existe déjà' };
    }

    const id = crypto.randomUUID();

    db.prepare('INSERT INTO services (id, name, description, category, unitPrice, created_by, tenant_id, trackStock, stockItemName, stockQuantity, minStockAlert, unit) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), description, category, Math.round(unitPrice), session.userId, activeTenantId, trackStock, resolvedStockItemName, stockQuantity, minStockAlert, unit);

    logAudit('CREATE', 'service', id, `Nouveau service créé: ${name.trim()}`, session.userId, session.name || session.username || null, activeTenantId);

    const service = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as DbService;
    return { success: true, data: service };
  } catch (error) {
    console.error('[Action createService] Error:', error);
    return { success: false, error: 'Failed to create service' };
  }
}

export async function updateService(id: string, data: ServiceUpdateRequest): Promise<ActionResponse<DbService>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (session.role !== 'admin') return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const existingService = db.prepare(`SELECT * FROM services WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbService | undefined;
    if (!existingService) return { success: false, error: 'Service not found' };

    const validation = serviceUpdateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const valData = validation.data as any;
    const { name, description, category, unitPrice, trackStock, stockItemName, stockQuantity, minStockAlert, unit } = valData;
    const resolvedStockItemName = trackStock
      ? derivePhysicalStockName(name, stockItemName)
      : stockItemName
      ? stockItemName.trim()
      : existingService.stockItemName ?? null;

    if (name && name.trim() !== '') {
      const duplicate = db.prepare(`SELECT id FROM services WHERE lower(name) = lower(?) AND id != ? AND deletedAt IS NULL${tf.sql}`).get(name.trim(), id, ...tf.params);
      if (duplicate) return { success: false, error: 'Un service avec ce nom existe déjà' };
    }

    db.prepare('UPDATE services SET name = ?, description = ?, category = ?, unitPrice = ?, trackStock = ?, stockItemName = ?, stockQuantity = ?, minStockAlert = ?, unit = ? WHERE id = ?')
      .run(name.trim(), description, category, Math.round(unitPrice), trackStock ?? 0, resolvedStockItemName, stockQuantity ?? 0, minStockAlert ?? 5, unit ?? 'Unité', id);

    logAudit('UPDATE', 'service', id, `Service mis à jour: ${name.trim()}`, session.userId, session.name || session.username || null, activeTenantId);

    const service = db.prepare('SELECT * FROM services WHERE id = ?').get(id) as DbService;
    return { success: true, data: service };
  } catch (error) {
    console.error('[Action updateService] Error:', error);
    return { success: false, error: 'Failed to update service' };
  }
}

export async function deleteService(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (session.role !== 'admin') return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const service = db.prepare(`SELECT * FROM services WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbService | undefined;
    if (!service) return { success: false, error: 'Service not found' };

    db.prepare("UPDATE services SET deletedAt = datetime('now') WHERE id = ?").run(id);
    logAudit('DELETE', 'service', id, `Service supprimé: ${service.name}`, session.userId, session.name || session.username || null, activeTenantId);
    
    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteService] Error:', error);
    return { success: false, error: 'Failed to delete service' };
  }
}
