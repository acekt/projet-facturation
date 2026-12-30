import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { localDay } from "@/lib/format";
import { loadDocuments } from "@/lib/kpi/documents";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";
import {
  addBalance, emptyTotals, invoiceBalances, isDraftStatus, isLive, licenceState,
  type LicenceState, type TenantStatus,
} from "@/lib/kpi/rules";

export interface TenantListItem {
  id: string;
  name: string;
  /** Statut enregistré ; l'état affiché est `licence.state` (échéance comprise). */
  status: TenantStatus;
  licence: LicenceState;
  planId: string | null;
  planName: string | null;
  priceXaf: number;
  billingPeriod: string | null;
  country: string | null;
  /** Utilisateurs actifs, comme le quota de la formule. */
  usersCount: number;
  devicesCount: number;
  /** Quotas de la formule ; null sans formule ou sans limite. */
  maxUsers: number | null;
  maxDevices: number | null;
  createdAt: string;
}

export interface Tenant360Data {
  tenant: {
    id: string;
    name: string;
    status: TenantStatus;
    licence: LicenceState;
    country: string | null;
    trialEndsAt: string | null;
    licenseExpiresAt: string | null;
    suspendedReason: string | null;
    suspendedAt: string | null;
    notes: string | null;
    createdAt: string;
    updatedAt: string;
  };
  plan: {
    id: string;
    code: string;
    name: string;
    priceXaf: number;
    billingPeriod: string;
    maxUsers: number | null;
    maxDevices: number | null;
  } | null;
  users: Array<{
    id: string;
    email: string;
    fullName: string | null;
    role: string;
    isActive: boolean;
    createdAt: string;
  }>;
  devices: Array<{
    deviceId: string;
    deviceName: string | null;
    os: string | null;
    appVersion: string | null;
    lastSeenAt: string;
    lastSyncAt: string | null;
    lastStatus: "success" | "error" | "pending";
  }>;
  recentSyncRuns: Array<{
    id: string;
    deviceId: string;
    durationMs: number;
    pushed: number;
    pulled: number;
    errorCount: number;
    createdAt: string;
  }>;
  finance: {
    invoicesCount: number;
    quotesCount: number;
    totalRevenueXaf: number;
    totalPaidXaf: number;
    pendingXaf: number;
    overdueCount: number;
    overdueXaf: number;
  };
  auditLogs: Array<{
    id: string;
    actorEmail: string;
    action: string;
    reason: string | null;
    createdAt: string;
    metadata: Record<string, unknown>;
  }>;
  /** Nombre total d'entrées d'audit de l'entreprise (seules les 50 dernières sont chargées). */
  auditTotal: number;
}

/**
 * Récupération brute des entreprises clientes avec Service Role sans accès aux cookies.
 */
async function fetchTenantsListRaw(): Promise<TenantListItem[]> {
  const supabase = createAdminClient();
  const now = Date.now();
  const rows = await fetchAll<any>("entreprises", (from, to, count) =>
    supabase
      .from("tenants")
      .select(
        "id, name, status, country, license_expires_at, trial_ends_at, created_at, plan_id, plans(name, price_xaf, billing_period, max_users, max_devices), profiles(count), sync_devices(count)",
        count,
      )
      .eq("profiles.is_active", true)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, to));

  return rows.map((t) => ({
    id: t.id,
    name: t.name || "Entreprise sans nom",
    status: (t.status || "active").toLowerCase(),
    licence: licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now),
    planId: t.plan_id || null,
    planName: t.plans?.name || null,
    priceXaf: Number(t.plans?.price_xaf || 0),
    billingPeriod: t.plans?.billing_period || null,
    country: t.country || null,
    usersCount: t.profiles?.[0]?.count || 0,
    devicesCount: t.sync_devices?.[0]?.count || 0,
    maxUsers: t.plans?.max_users ?? null,
    maxDevices: t.plans?.max_devices ?? null,
    createdAt: t.created_at,
  }));
}

const getCachedTenantsList = unstable_cache(
  fetchTenantsListRaw,
  ["hub-tenants-list-all"],
  {
    revalidate: 30,
    tags: ["hub-tenants", "hub-kpis"],
  }
);

/**
 * Récupère la liste des entreprises clientes. Mémoïsé par requête via React.cache().
 */
export const getTenantsList = cache(async (): Promise<TenantListItem[]> => {
  await requireSuperadmin();
  return getCachedTenantsList();
});

const AUDIT_SHOWN = 50;

/**
 * Récupère la vue 360° exhaustive d'un tenant pour le Super Admin.
 */
export const getTenant360 = cache(async (tenantId: string): Promise<Tenant360Data | null> => {
  await requireSuperadmin();
  const supabase = createAdminClient();

  // 1. Entreprise. Un identifiant inconnu ou mal formé donne « entreprise introuvable », une panne donne l'écran d'erreur.
  const { data: tenant, error: tenantErr } = await supabase.from("tenants").select("*, plans(*)").eq("id", tenantId).single();
  if (tenantErr && tenantErr.code !== "PGRST116" && tenantErr.code !== "22P02") {
    throw new Error(`Lecture impossible (entreprise) : ${tenantErr.message}`);
  }
  if (!tenant) return null;

  // 2 à 6. Exécution simultanée de tous les sous-enregistrements sans aucun waterfall
  const [usersData, devicesData, runsResult, documents, auditResult] = await Promise.all([
    fetchAll<any>("utilisateurs", (from, to, count) =>
      supabase
        .from("profiles")
        .select("id, email, full_name, role, is_active, created_at", count)
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)),
    fetchAll<any>("postes", (from, to, count) =>
      supabase
        .from("sync_devices")
        .select("device_id, device_name, os, app_version, last_seen_at, last_sync_at, last_status", count)
        .eq("tenant_id", tenantId)
        .order("last_seen_at", { ascending: false })
        .order("device_id")
        .range(from, to)),
    supabase
      .from("sync_runs")
      .select("id, device_id, duration_ms, pushed, pulled, error_count, created_at")
      .eq("tenant_id", tenantId)
      .order("created_at", { ascending: false })
      .limit(10),
    loadDocuments(supabase, tenantId),
    supabase
      .from("hub_audit_logs")
      .select("id, actor_email, action, reason, created_at, metadata", { count: "exact" })
      .or(`tenant_id.eq.${tenantId},target_id.eq.${tenantId}`)
      .order("created_at", { ascending: false })
      .limit(AUDIT_SHOWN),
  ]);
  const syncRunsData = unwrap<any[]>("dernières synchronisations", runsResult);
  const auditData = unwrap<any[]>("journal d'audit", auditResult);

  // ADR-0106 : mêmes règles que le poste (ni brouillon ni annulée, avoirs déduits).
  const totals = emptyTotals();
  let overdueXaf = 0;
  for (const b of invoiceBalances(documents.invoices, documents.payments, documents.creditNotes, localDay())) {
    addBalance(totals, b);
    if (b.overdue) overdueXaf += b.outstanding;
  }
  const status = String(tenant.status || "active").toLowerCase() as TenantStatus;

  return {
    tenant: {
      id: tenant.id,
      name: tenant.name,
      status,
      licence: licenceState({ status, licenseExpiresAt: tenant.license_expires_at, trialEndsAt: tenant.trial_ends_at }),
      country: tenant.country || null,
      trialEndsAt: tenant.trial_ends_at,
      licenseExpiresAt: tenant.license_expires_at,
      suspendedReason: tenant.suspended_reason,
      suspendedAt: tenant.suspended_at,
      notes: tenant.notes,
      createdAt: tenant.created_at,
      updatedAt: tenant.updated_at,
    },
    plan: tenant.plans
      ? {
          id: tenant.plans.id,
          code: tenant.plans.code,
          name: tenant.plans.name,
          priceXaf: Number(tenant.plans.price_xaf || 0),
          billingPeriod: tenant.plans.billing_period,
          maxUsers: tenant.plans.max_users ?? null,
          maxDevices: tenant.plans.max_devices ?? null,
        }
      : null,
    users: (usersData || []).map((u) => ({
      id: u.id,
      email: u.email || "",
      fullName: u.full_name,
      role: u.role,
      isActive: u.is_active,
      createdAt: u.created_at,
    })),
    devices: (devicesData || []).map((d) => ({
      deviceId: d.device_id,
      deviceName: d.device_name,
      os: d.os,
      appVersion: d.app_version,
      lastSeenAt: d.last_seen_at,
      lastSyncAt: d.last_sync_at,
      lastStatus: d.last_status || "pending",
    })),
    recentSyncRuns: (syncRunsData || []).map((r) => ({
      id: r.id,
      deviceId: r.device_id,
      durationMs: r.duration_ms,
      pushed: r.pushed,
      pulled: r.pulled,
      errorCount: r.error_count,
      createdAt: r.created_at,
    })),
    finance: {
      invoicesCount: totals.count,
      quotesCount: documents.quotes.filter((q) => isLive(q) && !isDraftStatus(q.status)).length,
      totalRevenueXaf: totals.net,
      totalPaidXaf: totals.paid,
      pendingXaf: totals.outstanding,
      overdueCount: totals.overdue,
      overdueXaf,
    },
    auditLogs: (auditData || []).map((a) => ({
      id: a.id,
      actorEmail: a.actor_email,
      action: a.action,
      reason: a.reason,
      createdAt: a.created_at,
      metadata: (a.metadata || {}) as Record<string, unknown>,
    })),
    auditTotal: auditResult.count ?? (auditData || []).length,
  };
});
