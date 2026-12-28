import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { unwrap } from "@/lib/kpi/fetch-all";

export interface HubAuditItem {
  id: string;
  createdAt: string;
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string | null;
  tenantId: string | null;
  tenantName: string | null;
  reason: string | null;
  metadata: Record<string, any>;
  ipAddress: string | null;
  userAgent: string | null;
}

/** Entrées chargées pour l'écran : les compteurs et les filtres portent tous sur ces lignes. */
export const AUDIT_LOG_LIMIT = 1000;

export interface SecurityAuditOverviewData {
  summary: {
    /** Nombre total d'entrées en base, même au-delà des lignes chargées. */
    totalLogs: number;
    breakGlassCount: number;
    suspensionsCount: number;
    planUpdatesCount: number;
    licenseExtensionsCount: number;
    uniqueActorsCount: number;
  };
  logs: HubAuditItem[];
}

/**
 * Récupération brute du journal d'audit avec Service Role sans accès aux cookies.
 */
async function fetchSecurityAuditLogsRaw(limit: number = AUDIT_LOG_LIMIT): Promise<SecurityAuditOverviewData> {
  const supabase = createAdminClient();

  const result = await supabase
    .from("hub_audit_logs")
    .select(`
      id,
      created_at,
      actor_id,
      actor_email,
      action,
      target_type,
      target_id,
      tenant_id,
      reason,
      metadata,
      ip_address,
      user_agent,
      tenants (
        name
      )
    `, { count: "exact" })
    .order("created_at", { ascending: false })
    .limit(limit);

  // ADR-0106 : une erreur de lecture donnait un journal vide, comme si rien n'avait été tracé.
  const rawLogs = unwrap("journal d'audit", result) || [];

  let breakGlassCount = 0;
  let suspensionsCount = 0;
  let planUpdatesCount = 0;
  let licenseExtensionsCount = 0;
  const uniqueActors = new Set<string>();

  const logs: HubAuditItem[] = rawLogs.map((item: any) => {
    uniqueActors.add(item.actor_email);
    // Audit 27/12 : les actions sont journalisées dans deux styles (« tenant.suspend », « LICENSE_EXTEND ») :
    // comparaison en majuscules, sinon suspensions et bris de glace restaient toujours à 0.
    const action = String(item.action || "").toUpperCase();

    // ADR-0105 : chaque consultation pendant un bris de glace est aussi journalisée (BREAK_GLASS_VIEW…) ;
    // le compteur ne retient que les ouvertures d'accès.
    if (action.includes("BREAK_GLASS_ACCESS")) breakGlassCount++;
    if (action.includes("SUSPEND")) suspensionsCount++;
    if (action.includes("PLAN")) planUpdatesCount++;
    if (action.includes("LICENSE") || action.includes("EXTEND")) licenseExtensionsCount++;

    return {
      id: item.id,
      createdAt: item.created_at,
      actorId: item.actor_id,
      actorEmail: item.actor_email,
      action: item.action,
      targetType: item.target_type,
      targetId: item.target_id,
      tenantId: item.tenant_id,
      tenantName: item.tenants?.name || null,
      reason: item.reason,
      metadata: item.metadata || {},
      ipAddress: item.ip_address,
      userAgent: item.user_agent,
    };
  });

  return {
    summary: {
      totalLogs: result.count ?? logs.length,
      breakGlassCount,
      suspensionsCount,
      planUpdatesCount,
      licenseExtensionsCount,
      uniqueActorsCount: uniqueActors.size,
    },
    logs,
  };
}

const getCachedSecurityAuditLogs = unstable_cache(
  fetchSecurityAuditLogsRaw,
  ["hub-security-audit-logs"],
  {
    revalidate: 15,
    tags: ["hub-audit", "hub-security"],
  }
);

/**
 * Récupère le journal d'audit immuable du Hub Web Super Admin.
 * Mémoïsé par requête via React.cache() et servi depuis le Data Cache en 0ms.
 */
export const getSecurityAuditLogs = cache(async (filters?: {
  action?: string;
  actorEmail?: string;
  limit?: number;
}): Promise<SecurityAuditOverviewData> => {
  await requireSuperadmin();
  const base = await getCachedSecurityAuditLogs(filters?.limit || AUDIT_LOG_LIMIT);
  if (!filters) return base;

  let filteredLogs = base.logs;
  if (filters.action && filters.action !== "all") {
    filteredLogs = filteredLogs.filter((l) => l.action === filters.action);
  }
  if (filters.actorEmail && filters.actorEmail.trim().length > 0) {
    const em = filters.actorEmail.trim().toLowerCase();
    filteredLogs = filteredLogs.filter((l) => l.actorEmail.toLowerCase().includes(em));
  }
  return {
    summary: base.summary,
    logs: filteredLogs,
  };
});
