"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { getDashboardMetrics } from "@/app/actions/dashboard.actions"
import { useStore } from "@/lib/store"
import type { DashboardMetricsResponse } from "@/lib/types/api"
import { getLocalTodayIso } from "@/lib/utils"
import type { DashboardRange, PeriodBounds } from "@/lib/utils/dashboard-period"
import { toDashboardData, type DashboardData } from "@/lib/utils/dashboard-view"

/** Le montage déclenche plusieurs demandes identiques ; au-delà de ce délai, on relit toujours la base. */
const DEDUPE_WINDOW_MS = 1_500

/** Clé du cache d'une période (la même pour l'écriture, la lecture et le préchargement de DataSync). */
const cacheKeyOf = (range: DashboardRange, custom: PeriodBounds) => (range === "custom" ? `custom:${custom.start}:${custom.end}` : range)

export interface DashboardMetricsState {
  data: DashboardData
  loadError: string | null
  retry: () => void
  range: DashboardRange
  custom: PeriodBounds
  choose: (range: DashboardRange, custom?: PeriodBounds) => void
}

/** Indicateurs du tableau de bord, communs à l'administrateur et à l'opérateur : cache immédiat, puis relecture. */
export function useDashboardMetrics(errorMessage: string): DashboardMetricsState {
  const [range, setRange] = useState<DashboardRange>("month")
  const [custom, setCustom] = useState<PeriodBounds>(() => {
    const year = getLocalTodayIso().slice(0, 4)
    return { start: `${year}-01-01`, end: `${year}-12-31` }
  })
  const [loadError, setLoadError] = useState<string | null>(null)
  const [metrics, setMetrics] = useState<DashboardMetricsResponse | null>(() => {
    const state = useStore.getState()
    return state.dashboardCache?.month?.data ?? state.dashboardMetrics ?? null
  })

  const invoicesCount = useStore((state) => state.invoices.length)
  const paymentsCount = useStore((state) => state.payments.length)
  const quotesCount = useStore((state) => state.quotes.length)
  const preloaded = useStore((state) => state.dashboardMetrics)

  // Numéro de la dernière demande : une réponse lente ne doit pas remplacer celle de la période choisie ensuite.
  const requestIdRef = useRef(0)

  const load = useCallback(
    async (selected: DashboardRange, bounds: PeriodBounds, force: boolean) => {
      const key = cacheKeyOf(selected, bounds)
      const requestId = ++requestIdRef.current
      const cached = useStore.getState().dashboardCache?.[key]
      if (cached?.data) {
        // Dernière valeur connue tout de suite, puis relecture en arrière-plan.
        setMetrics(cached.data)
        setLoadError(null)
        if (!force && Date.now() - cached.fetchedAt < DEDUPE_WINDOW_MS) return
      }
      try {
        const res = selected === "custom" ? await getDashboardMetrics("custom", bounds.start, bounds.end) : await getDashboardMetrics(selected)
        if (requestId !== requestIdRef.current) return
        if (!res.success || !res.data) throw new Error(res.success ? "réponse vide" : res.error)
        setLoadError(null)
        setMetrics(res.data)
        useStore.getState().setDashboardCacheEntry(key, res.data)
        if (selected === "month") useStore.getState().setDashboardMetrics(res.data)
      } catch (error) {
        console.error("[Tableau de bord] lecture impossible :", error instanceof Error ? error.message : error)
        // Les derniers chiffres connus restent affichés : des zéros passeraient pour de vrais résultats.
        if (requestId === requestIdRef.current) setLoadError(errorMessage)
      }
    },
    [errorMessage]
  )

  // Le préchargement (DataSync) a déposé les indicateurs du mois : les afficher sans attendre la relecture.
  useEffect(() => {
    if (range === "month" && preloaded) setMetrics(preloaded)
  }, [preloaded, range])

  useEffect(() => {
    void load(range, custom, false)
  }, [range, custom, invoicesCount, paymentsCount, quotesCount, load])

  const retry = useCallback(() => void load(range, custom, true), [load, range, custom])

  useEffect(() => {
    window.addEventListener("facturier:data-refresh", retry)
    return () => window.removeEventListener("facturier:data-refresh", retry)
  }, [retry])

  const choose = useCallback((next: DashboardRange, bounds?: PeriodBounds) => {
    if (bounds) setCustom(bounds)
    setRange(next)
  }, [])

  const data = useMemo(() => toDashboardData(metrics), [metrics])
  return { data, loadError, retry, range, custom, choose }
}
