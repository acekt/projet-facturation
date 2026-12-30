"use server";

import db from '@/lib/db';
import { getSession } from '@/lib/api/auth';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import type { ActionResponse } from '@/lib/types/api';
import { Permissions } from '@/lib/permissions';
import { findAuditCodes } from '@/lib/utils/auditFormatter';

export async function getAuditLogs(limit?: number): Promise<ActionResponse<any[]>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewAuditLog(session.role)) {
      return { success: false, error: 'Unauthorized' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId, 'a');
    let sql = `
      SELECT a.*, COALESCE(NULLIF(trim(a.userName), ''), u.name, u.username, 'Système') as userName
      FROM audit_logs a
      LEFT JOIN users u ON u.id = a.userId
      WHERE 1=1${tf.sql}
      ORDER BY datetime(replace(a.createdAt, 'T', ' ')) DESC, a.rowid DESC
    `;
    const params: (string | number)[] = [...tf.params];
    if (typeof limit === 'number' && limit > 0) {
      sql += ' LIMIT ?';
      params.push(limit);
    } else {
      sql += ' LIMIT 50000';
    }
    const logs = db.prepare(sql).all(...params);
    return { success: true, data: logs };
  } catch (error) {
    console.error('[Action getAuditLogs] Error:', error);
    return { success: false, error: 'Le journal d\'audit n\'a pas pu être chargé.' };
  }
}

export async function getPaginatedAuditLogs(
  page: number = 1,
  limit: number = 100,
  search: string = "",
  actionFilter: string = "ALL",
  entityFilter: string = "ALL",
  sortOrder: "desc" | "asc" = "desc"
): Promise<ActionResponse<{ logs: any[], totalCount: number }>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewAuditLog(session.role)) {
      return { success: false, error: 'Unauthorized' };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId, 'a');

    let baseSql = `FROM audit_logs a LEFT JOIN users u ON u.id = a.userId WHERE 1=1${tf.sql}`;
    const params: any[] = [...tf.params];

    if (search && search.trim() !== '') {
      const query = search.trim().slice(0, 200);
      // « % » et « _ » saisis au clavier sont cherchés tels quels, pas comme des jokers.
      const likeQuery = `%${query.replace(/[\\%_]/g, '\\$&')}%`;
      const codes = findAuditCodes(query);
      const placeholders = (values: string[]) => values.map(() => '?').join(', ');
      baseSql += ` AND (a.action LIKE ? ESCAPE '\\' OR a.entityType LIKE ? ESCAPE '\\' OR a.details LIKE ? ESCAPE '\\'
        OR COALESCE(NULLIF(trim(a.userName), ''), u.name, u.username, 'Système') LIKE ? ESCAPE '\\'
        OR strftime('%d/%m/%Y', datetime(replace(a.createdAt, 'T', ' '), '+1 hour')) LIKE ? ESCAPE '\\'`;
      params.push(likeQuery, likeQuery, likeQuery, likeQuery, likeQuery);
      if (codes.actions.length > 0) {
        baseSql += ` OR upper(a.action) IN (${placeholders(codes.actions)})`;
        params.push(...codes.actions);
      }
      if (codes.entities.length > 0) {
        baseSql += ` OR lower(a.entityType) IN (${placeholders(codes.entities)})`;
        params.push(...codes.entities);
      }
      baseSql += ')';
    }

    if (actionFilter && actionFilter !== 'ALL') {
      const act = actionFilter.toUpperCase();
      if (act === 'CREATE') {
        baseSql += ` AND (upper(a.action) = 'CREATE' OR upper(a.action) LIKE '%_CREATE' OR upper(a.action) = 'STOCK_IN')`;
      } else if (act === 'UPDATE') {
        baseSql += ` AND (upper(a.action) = 'UPDATE' OR upper(a.action) LIKE '%_UPDATE' OR upper(a.action) LIKE '%_CANCEL' OR upper(a.action) LIKE '%_CONVERT' OR upper(a.action) LIKE '%_REFUND' OR upper(a.action) = 'STOCK_OUT' OR upper(a.action) = 'PASSWORD_CHANGED')`;
      } else if (act === 'DELETE') {
        baseSql += ` AND (upper(a.action) = 'DELETE' OR upper(a.action) LIKE '%_DELETE')`;
      } else if (act === 'SHARE') {
        baseSql += ` AND upper(a.action) = 'SHARE'`;
      } else if (act === 'LOGIN') {
        baseSql += ` AND (upper(a.action) LIKE 'LOGIN%' OR upper(a.action) LIKE 'USER_LOGIN%' OR upper(a.action) LIKE 'LOGOUT%' OR upper(a.action) LIKE 'USER_LOGOUT%' OR upper(a.action) = 'SUSPICIOUS_BRUTE_FORCE')`;
      } else if (act === 'BACKUP') {
        baseSql += ` AND (upper(a.action) = 'BACKUP' OR upper(a.action) LIKE 'RESTORE%')`;
      } else {
        baseSql += ` AND upper(a.action) = ?`;
        params.push(act);
      }
    }

    if (entityFilter && entityFilter !== 'ALL') {
      const ent = entityFilter.toLowerCase();
      if (ent === 'credit_note') {
        baseSql += ` AND lower(a.entityType) IN ('credit_note', 'creditnote')`;
      } else if (ent === 'ledger') {
        baseSql += ` AND lower(a.entityType) IN ('ledger', 'ledger_entry')`;
      } else if (ent === 'stock') {
        // Avant l'ADR-0109, les mouvements manuels étaient enregistrés sous l'objet « service ».
        baseSql += ` AND (lower(a.entityType) IN ('stock', 'stock_movement') OR (lower(a.entityType) = 'service' AND a.details LIKE '% de stock manuelle%'))`;
      } else if (ent === 'user' || ent === 'auth') {
        baseSql += ` AND lower(a.entityType) IN ('user', 'auth', 'security')`;
      } else {
        baseSql += ` AND lower(a.entityType) = ?`;
        params.push(ent);
      }
    }

    const countRow = db.prepare(`SELECT COUNT(*) as count ${baseSql}`).get(...params) as { count: number };
    const totalCount = countRow.count;

    const offset = (page - 1) * limit;
    const orderDir = sortOrder === 'asc' ? 'ASC' : 'DESC';
    const logs = db.prepare(`
      SELECT a.*, COALESCE(NULLIF(trim(a.userName), ''), u.name, u.username, 'Système') as userName
      ${baseSql}
      ORDER BY datetime(replace(a.createdAt, 'T', ' ')) ${orderDir}, a.rowid ${orderDir}
      LIMIT ? OFFSET ?
    `).all(...params, limit, offset);

    return { success: true, data: { logs, totalCount } };
  } catch (error) {
    console.error('[Action getPaginatedAuditLogs] Error:', error);
    return { success: false, error: 'Le journal d\'audit n\'a pas pu être chargé.' };
  }
}
