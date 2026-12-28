import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { lastLocalDays, localDay } from "@/lib/format";
import { loadDocuments } from "@/lib/kpi/documents";
import { fetchAll } from "@/lib/kpi/fetch-all";
import {
  addBalance, countedPayments, documentDay, emptyTotals, invoiceBalances, isPendingQuote, licenceState,
  paymentMethodLabel, recoveryRate, tenantMonthlyRevenue, type Totals,
} from "@/lib/kpi/rules";

export interface TopTenantRevenue {
  tenantId: string;
  tenantName: string;
  planName: string;
  invoicesCount: number;
  invoicedXaf: number;
  paidXaf: number;
  outstandingXaf: number;
  /** null : aucune facture émise. */
  recoveryRate: number | null;
}

export interface PaymentMethodBreakdown {
  method: string;
  label: string;
  totalXaf: number;
  count: number;
  percentage: number;
}

export interface RevenueTimeSeriesPoint {
  date: string;
  invoicedXaf: number;
  paidXaf: number;
}

export interface FinancialOverviewData {
  summary: {
    totalInvoicedXaf: number;
    totalPaidXaf: number;
    outstandingXaf: number;
    overdueXaf: number;
    recoveryRate: number | null;
    /** Devis encore ouverts : ni brouillon, ni converti, ni refusé, ni expiré. */
    pendingQuotesXaf: number;
    pendingQuotesCount: number;
    invoicesCount: number;
    paidInvoicesCount: number;
    overdueInvoicesCount: number;
    mrrEstimateXaf: number;
  };
  topTenants: TopTenantRevenue[];
  paymentMethods: PaymentMethodBreakdown[];
  timeSeries: RevenueTimeSeriesPoint[];
}

/**
 * Récupération brute des données financières avec Service Role et exécution parallèle Promise.all.
 * Fonction pure sans accès aux cookies pour permettre la mise en cache multi-requêtes via unstable_cache.
 * ADR-0106 : mêmes règles que le poste (ni brouillon ni annulée, avoirs déduits, retard calculé sur l'échéance).
 */
async function fetchFinancialOverviewRaw(): Promise<FinancialOverviewData> {
  const supabase = createAdminClient();
  const now = Date.now();

  const [tenantRows, documents] = await Promise.all([
    fetchAll<any>("entreprises", (from, to, count) =>
      supabase
        .from("tenants")
        .select("id, name, status, license_expires_at, trial_ends_at, plans(name, price_xaf, billing_period)", count)
        .order("id")
        .range(from, to)),
    loadDocuments(supabase),
  ]);

  let mrrEstimateXaf = 0;
  const tenantMap = new Map<string, { name: string; planName: string }>();
  for (const t of tenantRows) {
    tenantMap.set(t.id, { name: t.name || "Entreprise sans nom", planName: t.plans?.name || "Sans formule" });
    const { state } = licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now);
    mrrEstimateXaf += tenantMonthlyRevenue(t.status, state, t.plans);
  }

  const balances = invoiceBalances(documents.invoices, documents.payments, documents.creditNotes, localDay(now));
  const payments = countedPayments(documents.payments, balances);
  const totals = emptyTotals();
  const byTenant = new Map<string, Totals>();
  const days = new Map(lastLocalDays(30, now).map((d) => [d, { invoicedXaf: 0, paidXaf: 0 }]));
  let overdueXaf = 0;
  for (const b of balances) {
    addBalance(totals, b);
    byTenant.set(b.tenantId, addBalance(byTenant.get(b.tenantId) || emptyTotals(), b));
    if (b.overdue) overdueXaf += b.outstanding;
    const day = days.get(b.day);
    if (day) day.invoicedXaf += b.net;
  }

  const methods = new Map<string, { total: number; count: number }>();
  for (const p of payments) {
    const amount = Math.round(Number(p.amount) || 0);
    const label = paymentMethodLabel(p.payment_method);
    const cur = methods.get(label) || { total: 0, count: 0 };
    methods.set(label, { total: cur.total + amount, count: cur.count + 1 });
    const day = days.get(documentDay(p));
    if (day) day.paidXaf += amount;
  }

  const topTenants: TopTenantRevenue[] = [...byTenant.entries()]
    .map(([tenantId, t]) => {
      const info = tenantMap.get(tenantId) || { name: `Entreprise ${tenantId.slice(0, 8)}`, planName: "Inconnue" };
      return {
        tenantId,
        tenantName: info.name,
        planName: info.planName,
        invoicesCount: t.count,
        invoicedXaf: t.net,
        paidXaf: t.paid,
        outstandingXaf: t.outstanding,
        recoveryRate: recoveryRate(t),
      };
    })
    .sort((a, b) => b.invoicedXaf - a.invoicedXaf)
    .slice(0, 10);

  const paymentMethods: PaymentMethodBreakdown[] = [...methods.entries()]
    .map(([label, m]) => ({
      method: label,
      label,
      totalXaf: m.total,
      count: m.count,
      percentage: totals.paid > 0 ? Math.round((m.total / totals.paid) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.totalXaf - a.totalXaf);

  const pendingQuotes = documents.quotes.filter((q) => isPendingQuote(q, localDay(now)));

  return {
    summary: {
      totalInvoicedXaf: totals.net,
      totalPaidXaf: totals.paid,
      outstandingXaf: totals.outstanding,
      overdueXaf,
      recoveryRate: recoveryRate(totals),
      pendingQuotesXaf: pendingQuotes.reduce((sum, q) => sum + Math.round(Number(q.total) || 0), 0),
      pendingQuotesCount: pendingQuotes.length,
      invoicesCount: totals.count,
      paidInvoicesCount: totals.settled,
      overdueInvoicesCount: totals.overdue,
      mrrEstimateXaf: Math.round(mrrEstimateXaf),
    },
    topTenants,
    paymentMethods,
    timeSeries: [...days.entries()].map(([date, v]) => ({ date, ...v })),
  };
}

/**
 * Cache intermédiaire sur le Data Cache Next.js (Vercel Edge / Node).
 * Revalidation toutes les 30s avec tag d'invalidation 'hub-finance'.
 */
const getCachedFinancialOverview = unstable_cache(
  fetchFinancialOverviewRaw,
  ["hub-financial-overview"],
  {
    revalidate: 30,
    tags: ["hub-finance", "hub-kpis"],
  }
);

/**
 * Point d'entrée sécurisé pour les composants serveur du Hub.
 * Valide l'authentification Superadmin puis sert les données depuis le Data Cache en 0ms.
 */
export const getFinancialOverview = cache(async (): Promise<FinancialOverviewData> => {
  await requireSuperadmin();
  return getCachedFinancialOverview();
});
