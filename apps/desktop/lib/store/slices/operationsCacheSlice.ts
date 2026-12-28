"use client";

import { StateCreator } from "zustand";
import { getLowStockAlerts, getStockCatalog } from "@/app/actions/stock.actions";
import type { LedgerEntry, LedgerFacets, LedgerSummary } from "@/lib/repositories/LedgerRepository";
import type { DashboardMetricsResponse } from "@/lib/types/api";

export interface LedgerCachePayload {
  entries: LedgerEntry[];
  summary: LedgerSummary | null;
  facets?: LedgerFacets | null;
  fetchedAt: number;
}

export interface DashboardCachePayload {
  data: DashboardMetricsResponse;
  fetchedAt: number;
}

export interface AuditCachePayload {
  logs: any[];
  totalCount: number;
  fetchedAt: number;
}

export interface OperationsCacheSlice {
  stockCatalog: any[];
  lowStockAlerts: any[];
  lastStockFetchAt: number;
  isFetchingStock: boolean;
  setStockCatalog: (catalog: any[]) => void;
  setLowStockAlerts: (alerts: any[]) => void;
  refreshStockData: (force?: boolean) => Promise<void>;

  ledgerCache: Record<string, LedgerCachePayload>;
  setLedgerCacheEntry: (key: string, entries: LedgerEntry[], summary: LedgerSummary | null, facets?: LedgerFacets | null) => void;
  invalidateLedgerCache: () => void;

  dashboardCache: Record<string, DashboardCachePayload>;
  setDashboardCacheEntry: (key: string, data: DashboardMetricsResponse) => void;
  invalidateDashboardCache: () => void;

  auditCache: Record<string, AuditCachePayload>;
  setAuditCacheEntry: (key: string, logs: any[], totalCount: number) => void;
  invalidateAuditCache: () => void;
}

const STOCK_CACHE_TTL_MS = 60_000;

/** Actualisation demandée pendant un chargement en cours : elle est refaite juste après (ADR-0106). */
let stockRefreshQueued = false;

/**
 * Reporte les quantités à jour sur les services gardés en mémoire (ADR-0106). Sans cela, après une vente, un avoir
 * ou un mouvement manuel, la page Services et le contrôle de stock des éditeurs gardaient l'ancienne quantité.
 */
function withFreshStock(state: OperationsCacheSlice, catalog: any[]) {
  const services = (state as unknown as { services?: any[] }).services;
  if (!Array.isArray(services) || services.length === 0) return {};
  const byId = new Map(catalog.map((item) => [item.id, item]));
  let changed = false;
  const next = services.map((service) => {
    const fresh = byId.get(service.id);
    if (!fresh || (fresh.stockQuantity === service.stockQuantity && fresh.minStockAlert === service.minStockAlert)) return service;
    changed = true;
    return { ...service, stockQuantity: fresh.stockQuantity, minStockAlert: fresh.minStockAlert };
  });
  return changed ? ({ services: next } as object) : {};
}

export const createOperationsCacheSlice: StateCreator<
  OperationsCacheSlice,
  [],
  [],
  OperationsCacheSlice
> = (set, get) => ({
  stockCatalog: [],
  lowStockAlerts: [],
  lastStockFetchAt: 0,
  isFetchingStock: false,

  setStockCatalog: (stockCatalog) => {
    const alerts = stockCatalog.filter(
      (item) => Number(item.stockQuantity) <= Number(item.minStockAlert)
    );
    set((state) => ({
      stockCatalog,
      lowStockAlerts: alerts,
      lastStockFetchAt: Date.now(),
      ...withFreshStock(state, stockCatalog),
    }));
  },

  setLowStockAlerts: (lowStockAlerts) => set({ lowStockAlerts }),

  refreshStockData: async (force = false) => {
    const state = get();
    if (state.isFetchingStock) {
      if (force) stockRefreshQueued = true;
      return;
    }
    const now = Date.now();
    if (!force && state.lastStockFetchAt > 0 && now - state.lastStockFetchAt < STOCK_CACHE_TTL_MS) {
      return;
    }

    set({ isFetchingStock: true });
    try {
      const [catalogRes, alertsRes] = await Promise.all([
        getStockCatalog(),
        getLowStockAlerts(),
      ]);

      const nextCatalog = catalogRes.success && catalogRes.data ? catalogRes.data : state.stockCatalog;
      const nextAlerts =
        alertsRes.success && alertsRes.data
          ? alertsRes.data
          : nextCatalog.filter((item: any) => Number(item.stockQuantity) <= Number(item.minStockAlert));

      set((current) => ({
        stockCatalog: nextCatalog,
        lowStockAlerts: nextAlerts,
        lastStockFetchAt: Date.now(),
        ...withFreshStock(current, nextCatalog),
      }));
    } catch {
      // Silently preserve existing cache on transient error
    } finally {
      set({ isFetchingStock: false });
      if (stockRefreshQueued) {
        stockRefreshQueued = false;
        await get().refreshStockData(true);
      }
    }
  },

  ledgerCache: {},

  setLedgerCacheEntry: (key, entries, summary, facets) =>
    set((state) => ({
      ledgerCache: {
        ...state.ledgerCache,
        [key]: {
          entries,
          summary,
          facets,
          fetchedAt: Date.now(),
        },
      },
    })),

  invalidateLedgerCache: () => set({ ledgerCache: {} }),

  dashboardCache: {},

  setDashboardCacheEntry: (key, data) =>
    set((state) => ({
      dashboardCache: {
        ...state.dashboardCache,
        [key]: {
          data,
          fetchedAt: Date.now(),
        },
      },
    })),

  invalidateDashboardCache: () => set({ dashboardCache: {} }),

  auditCache: {},

  setAuditCacheEntry: (key, logs, totalCount) =>
    set((state) => ({
      auditCache: {
        ...state.auditCache,
        [key]: {
          logs,
          totalCount,
          fetchedAt: Date.now(),
        },
      },
    })),

  invalidateAuditCache: () => set({ auditCache: {} }),
});

