import db from '@/lib/db';
import crypto from 'crypto';
import { resolveActiveTenantId } from '@/lib/api/tenant';

const getUserStmt = db.prepare('SELECT name, username, tenant_id FROM users WHERE id = ?');
const tenantsStmt = db.prepare("SELECT DISTINCT tenant_id AS id FROM users WHERE tenant_id IS NOT NULL AND tenant_id != '' LIMIT 2");
const insertAuditStmt = db.prepare(`
    INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
`);

/**
 * Événement sans compte connu (connexion refusée avec un identifiant inexistant) : il revient à l'organisation du poste
 * quand il n'y en a qu'une. Sans organisation, il restait invisible dans le journal jusqu'au démarrage suivant, qui
 * refaisait alors une copie de la base et toute la reprise des anciennes données.
 */
function onlyTenantOfThisDevice(): string | null {
    const rows = tenantsStmt.all() as Array<{ id: string }>;
    return rows.length === 1 ? rows[0].id : null;
}

export function logAudit(
    action: string,
    entityType: string,
    entityId: string | null,
    details: string,
    userId: string | null,
    userName?: string | null,
    tenantId?: string | null
) {
    try {
        let finalUserName = userName || null;
        let resolvedTenantId = tenantId || null;
        if (userId && (!finalUserName || !resolvedTenantId)) {
            try {
                const u = getUserStmt.get(userId) as { name?: string; username?: string; tenant_id?: string | null } | undefined;
                if (u) {
                    if (!finalUserName) finalUserName = u.name || u.username || null;
                    if (!resolvedTenantId) resolvedTenantId = u.tenant_id || null;
                }
            } catch {
                // ignore
            }
        }
        if (!resolvedTenantId) {
            resolvedTenantId = resolveActiveTenantId(userId, null) ?? (userId ? null : onlyTenantOfThisDevice());
        }
        const loggedUserName = finalUserName || (userId ? userId : 'Système');
        insertAuditStmt.run(
            crypto.randomUUID(),
            userId || null,
            loggedUserName,
            action,
            entityType,
            entityId,
            details,
            new Date().toISOString(),
            resolvedTenantId
        );
    } catch (e) {
        console.error("Failed to log audit:", e);
    }
}
