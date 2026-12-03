import db from '@/lib/db';

const TENANT_TABLES = [
  'clients',
  'quotes',
  'quote_items',
  'invoices',
  'invoice_items',
  'payments',
  'services',
  'users',
  'credit_notes',
  'credit_note_items',
  'audit_logs',
] as const;

/** Erreur levée lorsqu'aucune organisation fiable ne peut être déterminée (F4, F5 — lot L2, ADR-0099). */
export class TenantResolutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TenantResolutionError';
  }
}

const cleanTenant = (value?: string | null): string | null =>
  typeof value === 'string' && value.trim() !== '' ? value.trim() : null;

/**
 * Organisation active d'un utilisateur (correction F5, lot L2, ADR-0099).
 * - L'organisation enregistrée en base pour l'utilisateur fait autorité.
 * - Une organisation fournie par la session et DIFFÉRENTE de celle de l'utilisateur est refusée
 *   (`TenantResolutionError`) au lieu d'être acceptée telle quelle.
 * - Plus AUCUN repli sur l'organisation du premier administrateur : un utilisateur sans organisation, ou un
 *   appel sans contexte, renvoie `null` (et `buildTenantFilter` refusera alors la requête).
 * - Utilisateur inconnu de la base : l'organisation fournie (si elle existe) est renvoyée telle quelle ; la
 *   validité de la session elle-même est vérifiée par `getSession` (AUTH-01).
 */
export function resolveActiveTenantId(
  userId?: string | null,
  explicitTenantId?: string | null
): string | null {
  const explicit = cleanTenant(explicitTenantId);
  if (!userId) return explicit;

  let userRow: { tenant_id?: string | null } | undefined;
  try {
    userRow = db.prepare('SELECT tenant_id FROM users WHERE id = ?').get(userId) as { tenant_id?: string | null } | undefined;
  } catch {
    // Base pas encore initialisée (amorçage) : seule l'organisation fournie est connue.
    return explicit;
  }
  if (!userRow) return explicit;

  const own = cleanTenant(userRow.tenant_id);
  if (own && explicit && own !== explicit) {
    throw new TenantResolutionError("L'organisation de la session ne correspond pas à celle de l'utilisateur.");
  }
  return own ?? explicit;
}

/**
 * Builds a SQLite WHERE fragment and parameter list that enforces strict multi-tenant
 * isolation. All queries MUST filter strictly by tenant_id.
 *
 * Correction F4 (lot L2, ADR-0099) : une organisation absente ou vide est REFUSÉE
 * (`TenantResolutionError`) au lieu de produire un filtre vide qui exposait toutes les organisations.
 */
export function buildTenantFilter(
  tenantId: string | null | undefined,
  tableAlias?: string
): { sql: string; params: string[] } {
  if (!cleanTenant(tenantId)) {
    throw new TenantResolutionError('Organisation introuvable : accès refusé.');
  }
  const col = tableAlias ? `${tableAlias}.tenant_id` : 'tenant_id';
  return {
    sql: ` AND ${col} = ?`,
    params: [cleanTenant(tenantId) as string],
  };
}

/**
 * Migrates all local rows from a pre-provisioning local tenant_id (or NULL/empty)
 * to the canonical Cloud tenant_id returned by Supabase.
 */
export function reconcileLocalTenantId(
  cloudTenantId: string,
  previousLocalTenantId?: string | null
): void {
  if (!cloudTenantId) return;

  const tx = db.transaction(() => {
    for (const table of TENANT_TABLES) {
      try {
        if (previousLocalTenantId && previousLocalTenantId !== cloudTenantId) {
          db.prepare(
            `UPDATE ${table} SET tenant_id = ? WHERE tenant_id = ? OR tenant_id IS NULL OR tenant_id = ''`
          ).run(cloudTenantId, previousLocalTenantId);
        } else {
          db.prepare(
            `UPDATE ${table} SET tenant_id = ? WHERE tenant_id IS NULL OR tenant_id = ''`
          ).run(cloudTenantId);
        }
      } catch {
        // Ignore if table not yet initialized
      }
    }
  });

  tx();
}
