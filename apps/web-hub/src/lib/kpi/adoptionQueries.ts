import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { localDay } from "@/lib/format";
import { loadDocuments } from "@/lib/kpi/documents";
import { fetchAll } from "@/lib/kpi/fetch-all";
import {
  addBalance, countedPayments, emptyTotals, invoiceBalances, isDraftStatus, isLive, isOperational, licenceState,
  recoveryRate, type TenantState, type Totals,
} from "@/lib/kpi/rules";

export type HealthCategory = "champion" | "stable" | "watch" | "churn_risk";

export interface HealthScoreResult {
  activityScore: number; // 0 - 30
  volumeScore: number; // 0 - 25
  syncQualityScore: number; // 0 - 25
  recoveryScore: number; // 0 - 20
  totalScore: number; // 0 - 100
  category: HealthCategory;
  isGracePeriod: boolean;
}

export interface TenantHealthDetail {
  tenantId: string;
  tenantName: string;
  /** État réel de l'abonnement (échéance comprise). */
  state: TenantState;
  planName: string;
  createdAt: string;
  devicesCount: number;
  lastSeenAt: string | null;
  /** null : aucun poste ne s'est jamais connecté. */
  daysSinceLastSeen: number | null;
  invoicesCount: number;
  invoicesLast30d: number;
  totalInvoicedXaf: number;
  totalPaidXaf: number;
  /** null : aucune facture émise. */
  recoveryRate: number | null;
  /** Synchronisations des 30 derniers jours. */
  syncRunsCount: number;
  /** null : aucune synchronisation sur 30 jours. */
  syncSuccessRate: number | null;
  health: HealthScoreResult;
}

export interface FunnelStep {
  id: string;
  label: string;
  count: number;
  conversionRate: number; // Conversion depuis l'étape précédente
  overallRate: number; // Conversion depuis l'étape 1
  dropOffRate: number; // Taux d'abandon
  description: string;
}

export interface FeatureAdoptionMetric {
  featureKey: string;
  label: string;
  adoptedCount: number;
  totalCount: number;
  percentage: number;
  badge: string;
}

export interface AdoptionFunnelData {
  summary: {
    totalTenants: number;
    activeTenants: number;
    globalActivationRate: number;
    averageHealthScore: number;
    distribution: {
      champions: number;
      stable: number;
      watch: number;
      churnRisk: number;
    };
  };
  funnelSteps: FunnelStep[];
  featuresAdoption: FeatureAdoptionMetric[];
  churnRiskTenants: TenantHealthDetail[];
  allTenantsHealth: TenantHealthDetail[];
}

/**
 * Moteur algorithmique de calcul du Health Score client (0 - 100 pts).
 */
export function computeHealthScore(params: {
  createdAt: string;
  lastSeenAt: string | null;
  invoicesLast30d: number;
  syncRunsCount: number;
  syncErrorsCount: number;
  totalInvoicedXaf: number;
  totalPaidXaf: number;
  nowMs?: number;
}): HealthScoreResult {
  const now = params.nowMs ?? Date.now();
  const createdMs = new Date(params.createdAt).getTime();
  const isGracePeriod = (now - createdMs) < 7 * 24 * 60 * 60 * 1000;

  // 1. Activité & Fraîcheur de synchronisation (30 pts)
  let activityScore = 0;
  if (params.lastSeenAt) {
    const seenMs = new Date(params.lastSeenAt).getTime();
    const diffHours = (now - seenMs) / (3600 * 1000);
    if (diffHours <= 24) {
      activityScore = 30;
    } else if (diffHours <= 7 * 24) {
      activityScore = 15;
    } else {
      activityScore = 0;
    }
  } else if (isGracePeriod) {
    activityScore = 15; // Période d'onboarding initiale
  }

  // 2. Volume d'usage et facturation sur 30 jours (25 pts)
  let volumeScore = 0;
  if (params.invoicesLast30d >= 5) {
    volumeScore = 25;
  } else if (params.invoicesLast30d >= 1) {
    volumeScore = 15;
  } else if (isGracePeriod) {
    volumeScore = 10;
  } else {
    volumeScore = 0;
  }

  // 3. Fiabilité technique de la réplication (25 pts)
  let syncQualityScore = 0;
  if (params.syncRunsCount > 0) {
    const successRate = Math.max(
      0,
      ((params.syncRunsCount - params.syncErrorsCount) / params.syncRunsCount) * 100
    );
    if (successRate >= 95) {
      syncQualityScore = 25;
    } else if (successRate >= 80) {
      syncQualityScore = 15;
    } else {
      syncQualityScore = 5;
    }
  } else if (isGracePeriod) {
    syncQualityScore = 15;
  } else {
    syncQualityScore = 5;
  }

  // 4. Performance financière & recouvrement (20 pts)
  let recoveryScore = 0;
  if (params.totalInvoicedXaf > 0) {
    const recoveryRate = (params.totalPaidXaf / params.totalInvoicedXaf) * 100;
    if (recoveryRate >= 80) {
      recoveryScore = 20;
    } else if (recoveryRate >= 50) {
      recoveryScore = 10;
    } else {
      recoveryScore = 0;
    }
  } else {
    // Aucune créance émise
    recoveryScore = isGracePeriod ? 15 : 10;
  }

  const totalScore = Math.min(
    100,
    Math.max(0, activityScore + volumeScore + syncQualityScore + recoveryScore)
  );

  let category: HealthCategory = "churn_risk";
  if (totalScore >= 80) {
    category = "champion";
  } else if (totalScore >= 60) {
    category = "stable";
  } else if (totalScore >= 40) {
    category = "watch";
  } else {
    category = "churn_risk";
  }

  return {
    activityScore,
    volumeScore,
    syncQualityScore,
    recoveryScore,
    totalScore,
    category,
    isGracePeriod,
  };
}

/**
 * Récupération brute des données d'adoption avec Service Role, sans accès aux cookies.
 * ADR-0106 : mêmes règles que le poste pour les factures ; synchronisations des 30 derniers jours comptées par la base
 * (toute la table était lue, puis coupée à 1 000 lignes) ; étapes du parcours cumulatives (une étape ne peut plus
 * dépasser la précédente).
 */
async function fetchAdoptionFunnelDataRaw(): Promise<AdoptionFunnelData> {
  const supabase = createAdminClient();
  const now = Date.now();
  const since30d = new Date(now - 30 * 86_400_000).toISOString();
  const day30 = localDay(since30d);

  const [tenants, deviceRows, documents] = await Promise.all([
    fetchAll<any>("entreprises", (from, to, count) =>
      supabase
        .from("tenants")
        .select(
          "id, name, status, created_at, license_expires_at, trial_ends_at, plans(name), sync_total:sync_runs(count), sync_failed:sync_runs(count)",
          count,
        )
        .gte("sync_total.created_at", since30d)
        .gte("sync_failed.created_at", since30d)
        .gt("sync_failed.error_count", 0)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)),
    fetchAll<any>("postes", (from, to, count) =>
      supabase.from("sync_devices").select("device_id, tenant_id, last_seen_at", count).order("device_id").order("tenant_id").range(from, to)),
    loadDocuments(supabase),
  ]);
  const totalTenants = tenants.length;

  const devicesByTenant = new Map<string, { count: number; lastSeenAt: string | null }>();
  for (const d of deviceRows) {
    const cur = devicesByTenant.get(d.tenant_id) || { count: 0, lastSeenAt: null };
    cur.count++;
    if (!cur.lastSeenAt || new Date(d.last_seen_at) > new Date(cur.lastSeenAt)) cur.lastSeenAt = d.last_seen_at;
    devicesByTenant.set(d.tenant_id, cur);
  }

  const balances = invoiceBalances(documents.invoices, documents.payments, documents.creditNotes, localDay(now));
  const totalsByTenant = new Map<string, Totals & { last30d: number }>();
  for (const b of balances) {
    const cur = totalsByTenant.get(b.tenantId) || { ...emptyTotals(), last30d: 0 };
    addBalance(cur, b);
    if (b.day >= day30) cur.last30d++;
    totalsByTenant.set(b.tenantId, cur);
  }
  const withQuotes = new Set(documents.quotes.filter((q) => isLive(q) && !isDraftStatus(q.status)).map((q) => q.tenant_id));
  const withPayments = new Set(countedPayments(documents.payments, balances).map((p) => p.tenant_id));

  // Score de santé de chaque entreprise
  const allTenantsHealth: TenantHealthDetail[] = tenants.map((t: any) => {
    const devices = devicesByTenant.get(t.id) || { count: 0, lastSeenAt: null };
    const totals = totalsByTenant.get(t.id) || { ...emptyTotals(), last30d: 0 };
    const runs = Number(t.sync_total?.[0]?.count) || 0;
    const errors = Number(t.sync_failed?.[0]?.count) || 0;

    return {
      tenantId: t.id,
      tenantName: t.name || "Entreprise sans nom",
      state: licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now).state,
      planName: t.plans?.name || "Sans formule",
      createdAt: t.created_at,
      devicesCount: devices.count,
      lastSeenAt: devices.lastSeenAt,
      daysSinceLastSeen: devices.lastSeenAt ? Math.max(0, Math.floor((now - new Date(devices.lastSeenAt).getTime()) / 86_400_000)) : null,
      invoicesCount: totals.count,
      invoicesLast30d: totals.last30d,
      totalInvoicedXaf: totals.net,
      totalPaidXaf: totals.paid,
      recoveryRate: recoveryRate(totals),
      syncRunsCount: runs,
      syncSuccessRate: runs > 0 ? Math.round(((runs - errors) / runs) * 100) : null,
      health: computeHealthScore({
        createdAt: t.created_at,
        lastSeenAt: devices.lastSeenAt,
        invoicesLast30d: totals.last30d,
        syncRunsCount: runs,
        syncErrorsCount: errors,
        totalInvoicedXaf: totals.net,
        totalPaidXaf: totals.net - totals.outstanding,
        nowMs: now,
      }),
    };
  });

  // Parcours d'adoption : une étape est atteinte si elle, ou une étape suivante, est constatée.
  const reached = (t: TenantHealthDetail): number =>
    withPayments.has(t.tenantId) ? 4 : t.invoicesCount > 0 || withQuotes.has(t.tenantId) ? 3 : t.devicesCount > 0 ? 2 : 1;
  const counts = [1, 2, 3, 4].map((step) => allTenantsHealth.filter((t) => reached(t) >= step).length);
  const rate = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const STEPS = [
    { id: "step_1_created", label: "1. Entreprises inscrites", description: "Entreprises enregistrées dans le Hub" },
    { id: "step_2_device", label: "2. Premier poste connecté", description: "Application installée et première synchronisation faite" },
    { id: "step_3_document", label: "3. Première facture ou premier devis", description: "Au moins une facture ou un devis émis (hors brouillons)" },
    { id: "step_4_payment", label: "4. Premier règlement encaissé", description: "Au moins un règlement enregistré sur une facture émise" },
  ];
  const funnelSteps: FunnelStep[] = STEPS.map((step, i) => {
    const conversionRate = i === 0 ? rate(counts[0], totalTenants) : rate(counts[i], counts[i - 1]);
    return {
      ...step,
      count: counts[i],
      conversionRate,
      overallRate: rate(counts[i], totalTenants),
      dropOffRate: i === 0 || counts[i - 1] === 0 ? 0 : 100 - conversionRate,
    };
  });

  // Synthèse & Distribution Health Score
  const distribution = {
    champions: 0,
    stable: 0,
    watch: 0,
    churnRisk: 0,
  };

  let totalScoreSum = 0;
  let activeTenants = 0;
  for (const t of allTenantsHealth) {
    if (isOperational(t.state)) activeTenants++;
    totalScoreSum += t.health.totalScore;
    if (t.health.category === "champion") distribution.champions++;
    else if (t.health.category === "stable") distribution.stable++;
    else if (t.health.category === "watch") distribution.watch++;
    else distribution.churnRisk++;
  }
  const averageHealthScore = totalTenants > 0 ? Math.round(totalScoreSum / totalTenants) : 0;
  const globalActivationRate = rate(counts[3], totalTenants);

  const multiDeviceCount = allTenantsHealth.filter((t) => t.devicesCount > 1).length;
  const quotesCount = allTenantsHealth.filter((t) => withQuotes.has(t.tenantId)).length;
  const dailySyncCount = allTenantsHealth.filter((t) => t.lastSeenAt && now - new Date(t.lastSeenAt).getTime() <= 86_400_000).length;
  const feature = (featureKey: string, label: string, badge: string, adoptedCount: number): FeatureAdoptionMetric => ({
    featureKey, label, badge, adoptedCount, totalCount: totalTenants, percentage: rate(adoptedCount, totalTenants),
  });
  const featuresAdoption: FeatureAdoptionMetric[] = [
    feature("multi_device", "Plusieurs postes (2 ou plus)", "Postes", multiDeviceCount),
    feature("quotes", "Devis", "Ventes", quotesCount),
    feature("continuous_sync", "Synchronisation de moins de 24 h", "Synchronisation", dailySyncCount),
  ];

  // Entreprises à suivre : score faible ou aucun poste vu depuis plus de 14 jours, hors 7 premiers jours.
  const churnRiskTenants = allTenantsHealth
    .filter(
      (t) =>
        (t.health.category === "churn_risk" ||
          t.health.category === "watch" ||
          (t.daysSinceLastSeen !== null && t.daysSinceLastSeen > 14)) &&
        !t.health.isGracePeriod
    )
    .sort((a, b) => a.health.totalScore - b.health.totalScore);

  return {
    summary: {
      totalTenants,
      activeTenants,
      globalActivationRate,
      averageHealthScore,
      distribution,
    },
    funnelSteps,
    featuresAdoption,
    churnRiskTenants,
    allTenantsHealth,
  };
}

/**
 * Cache intermédiaire sur le Data Cache Next.js (Vercel Edge / Node).
 * Revalidation toutes les 30s avec tag d'invalidation 'hub-adoption'.
 */
const getCachedAdoptionFunnelData = unstable_cache(
  fetchAdoptionFunnelDataRaw,
  ["hub-adoption-funnel"],
  {
    revalidate: 30,
    tags: ["hub-adoption", "hub-kpis"],
  }
);

/**
 * Point d'entrée sécurisé pour les composants serveur du Hub.
 * Valide l'authentification Superadmin puis sert les données d'adoption depuis le Data Cache en 0ms.
 */
export const getAdoptionFunnelData = cache(async (): Promise<AdoptionFunnelData> => {
  await requireSuperadmin();
  return getCachedAdoptionFunnelData();
});
