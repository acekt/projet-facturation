"use client"

import { getDashboardMetrics } from "@/app/actions/dashboard.actions"
import * as React from "react"
import { useState, useEffect, useCallback, useRef } from "react"
import { motion } from "framer-motion"
import { useStore } from "@/lib/store"
import { AnimatedNumber, useAnimatedNumber } from "@/lib/hooks/useAnimatedNumber"
import type { DashboardMetricsResponse, PaymentMethodDistribution } from "@/lib/types/api"
import {
  Users,
  FileText,
  AlertCircle,
  ScrollText,
  ShieldCheck,
  Wallet,
  Package,
  CheckCircle2,
  ArrowUpRight,
  TrendingUp,
  CalendarRange,
} from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Button } from "@workspace/ui/components/button"
import { Badge } from "@workspace/ui/components/badge"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { formatCurrency, formatDate } from "@/lib/utils"
import { DashboardSkeleton } from "@/components/dashboard/skeleton"
import { DashboardRevenueChart } from "@/components/dashboard/DashboardRevenueChart"
import { DashboardActivityTimeline } from "@/components/dashboard/DashboardActivityTimeline"

interface DashboardAdminProps {
  onNavigate: (page: string) => void
}

type DashboardPeriod = "month" | "quarter" | "year" | "all" | "custom"

interface DashboardAdminData extends DashboardMetricsResponse {
  revenueData: Array<{ date: string; revenue: number; label: string; value: number }>
  paymentMethodData: PaymentMethodDistribution[]
  paymentMethods?: PaymentMethodDistribution[]
  userPerformance: Array<{ name: string; docsCount: number; totalRevenue: number }>
  topClients: Array<{ clientName: string; totalRevenue: number }>
  activityTimeline: Array<{ id: string; action: string; client: string; time: string }>
}

const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: string }> = [
  { value: "month", label: "30 jours" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Année" },
  { value: "all", label: "2023–2026" },
]

const FISCAL_YEARS = ["2026", "2025", "2024", "2023"] as const

function formatNumberOnly(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(Math.round(Number(value) || 0))
    .replace(/[\u00a0\u202f]/g, " ")
}

function getKpiAmountSizeClass(formattedValue: string): string {
  if (formattedValue.length >= 10) {
    return "text-base lg:text-lg 2xl:text-xl font-bold font-sans"
  }
  return "text-lg lg:text-xl 2xl:text-2xl font-bold font-sans"
}

function formatOperatorFullName(rawName: string): string {
  const normalized = (rawName || "").trim()
  if (normalized.toLowerCase() === "acek" || normalized.toLowerCase() === "acek@gmail.com") {
    return "Christ E. K. APINDA"
  }
  return normalized || "Opérateur"
}

function normalizeDashboardData(metrics?: DashboardMetricsResponse | null): DashboardAdminData {
  if (!metrics) {
    return {
      paidCount: 0,
      partiallyPaidCount: 0,
      unpaidCount: 0,
      pendingQuotesCount: 0,
      totalRevenue: 0,
      growth: "0",
      pendingRevenue: 0,
      overdueRevenue: 0,
      totalInvoicesCount: 0,
      revenueData: [],
      paymentMethodData: [],
      userPerformance: [],
      topClients: [],
      activityTimeline: [],
      ledgerSummary: {
        totalIn: 0,
        totalOut: 0,
        netTreasury: 0,
        averageMonthlyExpenses: 0,
      },
      cashflowSeries: [],
      forecastMetrics: {
        expectedInflows30d: 0,
        weightedQuotesPipeline: 0,
        totalPendingQuotesAmount: 0,
        projectedNetCash30d: 0,
        collectionRate: 100,
        quoteConversionRate: 0,
      },
      stockMetrics: {
        trackedCount: 0,
        lowStockCount: 0,
        outOfStockCount: 0,
        totalStockValue: 0,
        lowStockItems: [],
      },
      quotesPipelineAmount: {
        count: 0,
        ttc: 0,
        ht: 0,
      },
      pendingQuotesAmount: 0,
    }
  }

  return {
    paidCount: metrics.paidCount || 0,
    partiallyPaidCount: metrics.partiallyPaidCount || 0,
    unpaidCount: metrics.unpaidCount || 0,
    pendingQuotesCount: metrics.pendingQuotesCount || 0,
    totalRevenue: metrics.totalRevenue || 0,
    growth: String(metrics.growth ?? "0"),
    pendingRevenue: metrics.pendingRevenue || 0,
    overdueRevenue: metrics.overdueRevenue || 0,
    totalInvoicesCount: metrics.totalInvoicesCount || 0,
    revenueData: (metrics.revenueData || []).map((r) => ({
      date: r.date || r.label || "",
      revenue: r.revenue ?? r.value ?? 0,
      label: r.label || r.date || "",
      value: r.value ?? r.revenue ?? 0,
    })),
    paymentMethodData: (metrics.paymentMethods || metrics.paymentMethodData || []).map((m: any) => ({
      method: m.method,
      amount: Number(m.amount ?? 0),
      percentage: Number(m.percentage ?? m.amount ?? 0),
      count: m.count,
    })),
    paymentMethods: (metrics.paymentMethods || metrics.paymentMethodData || []).map((m: any) => ({
      method: m.method,
      amount: Number(m.amount ?? 0),
      percentage: Number(m.percentage ?? m.amount ?? 0),
      count: m.count,
    })),
    userPerformance: metrics.userPerformance || [],
    topClients: metrics.topClients || [],
    activityTimeline: metrics.activityTimeline || [],
    ledgerSummary: metrics.ledgerSummary || {
      totalIn: 0,
      totalOut: 0,
      netTreasury: 0,
      averageMonthlyExpenses: 0,
    },
    cashflowSeries: (metrics.cashflowSeries || []).map((c) => ({
      date: c.date || c.label || "",
      label: c.label || c.date || "",
      income: Number(c.income ?? 0),
      expense: Number(c.expense ?? 0),
      revenue: Number(c.revenue ?? 0),
    })),
    forecastMetrics: metrics.forecastMetrics || {
      expectedInflows30d: 0,
      weightedQuotesPipeline: 0,
      totalPendingQuotesAmount: 0,
      projectedNetCash30d: 0,
      collectionRate: 100,
      quoteConversionRate: 0,
    },
    stockMetrics: metrics.stockMetrics || {
      trackedCount: 0,
      lowStockCount: 0,
      outOfStockCount: 0,
      totalStockValue: 0,
      lowStockItems: [],
    },
    quotesPipelineAmount: metrics.quotesPipelineAmount || {
      count: 0,
      ttc: 0,
      ht: 0,
    },
    pendingQuotesAmount: metrics.pendingQuotesAmount ?? metrics.quotesPipelineAmount?.ttc ?? 0,
  }
}

export function DashboardAdmin({ onNavigate }: DashboardAdminProps) {
  const [isMounted, setIsMounted] = useState(false)
  const [period, setPeriod] = useState<DashboardPeriod>("month")
  const [customStartDate, setCustomStartDate] = useState<string>("2025-01-01")
  const [customEndDate, setCustomEndDate] = useState<string>("2025-12-31")
  const [draftStartDate, setDraftStartDate] = useState<string>("2025-01-01")
  const [draftEndDate, setDraftEndDate] = useState<string>("2025-12-31")

  const isDataLoaded = useStore((state) => state.isDataLoaded)
  const invoicesCount = useStore((state) => state.invoices.length)
  const paymentsCount = useStore((state) => state.payments.length)
  const quotesCount = useStore((state) => state.quotes.length)
  const cachedDashboardMetrics = useStore((state) => state.dashboardMetrics)
  const setDashboardMetrics = useStore((state) => state.setDashboardMetrics)
  const setDashboardCacheEntry = useStore((state) => state.setDashboardCacheEntry)

  const [data, setData] = useState<DashboardAdminData>(() => {
    const storeState = useStore.getState()
    const initialMetrics = storeState.dashboardCache?.["month"]?.data || storeState.dashboardMetrics
    return normalizeDashboardData(initialMetrics)
  })

  // Cache mémoire par période pour affichage instantané à 0 ms sans latence ni saut
  const metricsCacheRef = useRef<Record<string, DashboardMetricsResponse>>({})

  const handlePeriodChange = useCallback((newPeriod: DashboardPeriod) => {
    const effectiveStart = newPeriod === "custom" ? customStartDate : ""
    const effectiveEnd = newPeriod === "custom" ? customEndDate : ""
    const cacheKey = `${newPeriod}-${effectiveStart}-${effectiveEnd}`

    // Si la période est déjà en cache mémoire, affiche instantanément en 0 ms
    if (metricsCacheRef.current[cacheKey]) {
      setData(normalizeDashboardData(metricsCacheRef.current[cacheKey]))
    }
    setPeriod(newPeriod)
  }, [customStartDate, customEndDate])

  const fetchMetrics = useCallback(
    async (selectedPeriod: DashboardPeriod, startStr?: string, endStr?: string, forceRefresh = false) => {
      const effectiveStart = startStr || customStartDate
      const effectiveEnd = endStr || customEndDate
      const cacheKey = `${selectedPeriod}-${effectiveStart}-${effectiveEnd}`
      const storeCacheKey = selectedPeriod === "custom" ? `custom:${effectiveStart}:${effectiveEnd}` : selectedPeriod

      // Zéro latence : si présent dans le cache mémoire local, affichage synchrone
      if (metricsCacheRef.current[cacheKey] && !forceRefresh) {
        setData(normalizeDashboardData(metricsCacheRef.current[cacheKey]))
      } else {
        const cachedEntry = useStore.getState().dashboardCache?.[storeCacheKey]
        if (cachedEntry?.data) {
          metricsCacheRef.current[cacheKey] = cachedEntry.data
          setData(normalizeDashboardData(cachedEntry.data))
          if (!forceRefresh && Date.now() - cachedEntry.fetchedAt < 15_000) {
            return
          }
        }
      }

      try {
        const res =
          selectedPeriod === "custom"
            ? await getDashboardMetrics("custom", effectiveStart, effectiveEnd)
            : await getDashboardMetrics(selectedPeriod)
        if (!res.success) {
          console.warn("[Dashboard Admin] API returned error:", res.error)
          return
        }

        if (res.data) {
          metricsCacheRef.current[cacheKey] = res.data
          const formatted = normalizeDashboardData(res.data)
          setData(formatted)
          setDashboardCacheEntry(storeCacheKey, res.data)
          if (selectedPeriod === "month") {
            setDashboardMetrics(res.data)
          }
        }
      } catch (err: unknown) {
        console.error("[Dashboard Admin] Failed to fetch metrics:", err)
      }
    },
    [setDashboardMetrics, setDashboardCacheEntry, customStartDate, customEndDate]
  )

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // Synchronisation immédiate (0ms) dès que le bootstrap DataSync injecte les métriques dans Zustand
  useEffect(() => {
    const cacheKey = period === "custom" ? `custom:${customStartDate}:${customEndDate}` : period
    const cachedForPeriod = useStore.getState().dashboardCache?.[cacheKey]?.data
    if (cachedForPeriod) {
      metricsCacheRef.current[cacheKey] = cachedForPeriod
      setData(normalizeDashboardData(cachedForPeriod))
    } else if (period === "month" && cachedDashboardMetrics) {
      metricsCacheRef.current["month--"] = cachedDashboardMetrics
      setData(normalizeDashboardData(cachedDashboardMetrics))
    }
  }, [cachedDashboardMetrics, period, customStartDate, customEndDate])

  useEffect(() => {
    void fetchMetrics(period, customStartDate, customEndDate, false)
  }, [period, customStartDate, customEndDate, invoicesCount, paymentsCount, quotesCount, fetchMetrics])

  useEffect(() => {
    const onRefresh = () => {
      void fetchMetrics(period, customStartDate, customEndDate, true)
    }
    window.addEventListener("facturier:data-refresh", onRefresh)
    return () => window.removeEventListener("facturier:data-refresh", onRefresh)
  }, [period, customStartDate, customEndDate, fetchMetrics])

  // Smooth Count-Up sur les 6 KPIs exécutifs (tous les hooks restent inconditionnels AVANT tout early return)
  const totalRevenu = data?.totalRevenue ?? 0
  const animatedTotalRevenue = useAnimatedNumber(totalRevenu)
  const formattedTotalRevenu = formatNumberOnly(animatedTotalRevenue)

  const animatedNetTreasury = useAnimatedNumber(data?.ledgerSummary?.netTreasury ?? 0)
  const formattedNetTreasury = formatNumberOnly(animatedNetTreasury)

  const animatedPendingRevenue = useAnimatedNumber(data?.pendingRevenue ?? 0)
  const formattedPendingRevenue = formatNumberOnly(animatedPendingRevenue)

  const animatedStockValue = useAnimatedNumber(data?.stockMetrics?.totalStockValue ?? 0)
  const formattedStockValue = formatNumberOnly(animatedStockValue)

  const lowStockAlertCount = (data?.stockMetrics?.lowStockCount ?? 0) + (data?.stockMetrics?.outOfStockCount ?? 0)

  const forecastInflows30d =
    (data?.forecastMetrics?.expectedInflows30d ?? 0) + (data?.forecastMetrics?.weightedQuotesPipeline ?? 0)
  const animatedForecast30d = useAnimatedNumber(forecastInflows30d)
  const formattedForecast30d = formatNumberOnly(animatedForecast30d)

  const quotesPipelineTtc = data?.quotesPipelineAmount?.ttc ?? (data as any)?.pendingQuotesAmount ?? 0
  const animatedQuotesPipelineTtc = useAnimatedNumber(quotesPipelineTtc)
  const formattedQuotesPipelineTtc = formatNumberOnly(animatedQuotesPipelineTtc)

  // Zéro flash blanc : ne remplace jamais les données existantes par un squelette brutal
  if (!isMounted || (!isDataLoaded && !data)) {
    return <DashboardSkeleton />
  }

  const teamTotalDocs = (data?.userPerformance || []).reduce((acc, u) => acc + Number(u.docsCount || 0), 0)
  const teamTotalRevenue = (data?.userPerformance || []).reduce((acc, u) => acc + Number(u.totalRevenue || 0), 0)

  const handleSelectFiscalYear = (year: string) => {
    const start = `${year}-01-01`
    const end = `${year}-12-31`
    const cacheKey = `custom-${start}-${end}`
    if (metricsCacheRef.current[cacheKey]) {
      setData(normalizeDashboardData(metricsCacheRef.current[cacheKey]))
    }
    setDraftStartDate(start)
    setDraftEndDate(end)
    setCustomStartDate(start)
    setCustomEndDate(end)
    setPeriod("custom")
  }

  const handleApplyCustomRange = () => {
    if (!draftStartDate || !draftEndDate) return
    const [orderedStart, orderedEnd] =
      draftStartDate <= draftEndDate ? [draftStartDate, draftEndDate] : [draftEndDate, draftStartDate]
    const cacheKey = `custom-${orderedStart}-${orderedEnd}`
    if (metricsCacheRef.current[cacheKey]) {
      setData(normalizeDashboardData(metricsCacheRef.current[cacheKey]))
    }
    setDraftStartDate(orderedStart)
    setDraftEndDate(orderedEnd)
    setCustomStartDate(orderedStart)
    setCustomEndDate(orderedEnd)
    setPeriod("custom")
  }

  const formatYAxis = (val: number) => {
    if (val === 0) return "0"
    if (val >= 1000) {
      return new Intl.NumberFormat("fr-FR", {
        notation: "compact",
        compactDisplay: "short",
        maximumFractionDigits: 1,
      }).format(val)
    }
    return val.toString()
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Zone Haute Fixe : En-tête exécutif & Filtre temporel */}
      <div className="shrink-0 pb-3 border-b border-border bg-background z-10 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-foreground tracking-tighter">Tableau de Bord</h1>
            <p className="text-muted-foreground text-xs font-medium uppercase tracking-widest mt-1">
              Vision stratégique &amp; Pilotage financier 360°
            </p>
          </div>
          {/* Segmented Control Fluide avec indicateur glissant (Framer Motion layoutId) */}
          <div className="flex flex-wrap items-center gap-1 bg-slate-100 dark:bg-secondary/60 p-1 rounded-lg border border-border relative">
            {PERIOD_OPTIONS.map((opt) => {
              const isActive = period === opt.value
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handlePeriodChange(opt.value)}
                  className={`relative text-xs h-7 px-3 font-medium rounded-md transition-colors cursor-pointer select-none ${
                    isActive
                      ? "text-white font-semibold"
                      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="activePeriodIndicator"
                      className="absolute inset-0 bg-blue-600 rounded-md shadow-sm"
                      transition={{ type: "spring", stiffness: 450, damping: 35 }}
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              )
            })}
            <button
              type="button"
              onClick={() => handlePeriodChange("custom")}
              className={`relative text-xs h-7 px-3 font-medium rounded-md transition-colors cursor-pointer select-none flex items-center gap-1.5 ${
                period === "custom"
                  ? "text-white font-semibold"
                  : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
              }`}
            >
              {period === "custom" && (
                <motion.span
                  layoutId="activePeriodIndicator"
                  className="absolute inset-0 bg-blue-600 rounded-md shadow-sm"
                  transition={{ type: "spring", stiffness: 450, damping: 35 }}
                />
              )}
              <span className="relative z-10 flex items-center gap-1.5">
                <CalendarRange className="w-3.5 h-3.5" />
                Personnalisé
              </span>
            </button>
          </div>
        </div>

        {/* Barre de sélection de période personnalisée (Choix rapide d'exercice + Du ... Au ...) */}
        {period === "custom" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-lg bg-slate-50/90 dark:bg-secondary/40 border border-border/80 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground mr-1">
                Exercice :
              </span>
              {FISCAL_YEARS.map((yr) => {
                const isYearSelected =
                  customStartDate === `${yr}-01-01` && customEndDate === `${yr}-12-31`
                return (
                  <button
                    key={yr}
                    type="button"
                    onClick={() => handleSelectFiscalYear(yr)}
                    className={`h-6 px-2.5 rounded text-[11px] font-bold transition-all cursor-pointer border ${
                      isYearSelected
                        ? "bg-blue-600 text-white border-blue-600 shadow-xs"
                        : "bg-background text-foreground border-border hover:bg-secondary"
                    }`}
                  >
                    {yr}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Du</span>
                <DatePicker
                  value={draftStartDate}
                  onChange={setDraftStartDate}
                  className="h-7 px-2 text-xs font-mono bg-background border-border"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] font-bold uppercase text-muted-foreground">Au</span>
                <DatePicker
                  value={draftEndDate}
                  onChange={setDraftEndDate}
                  className="h-7 px-2 text-xs font-mono bg-background border-border"
                />
              </div>
              <Button
                size="sm"
                onClick={handleApplyCustomRange}
                className="h-7 px-3 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white cursor-pointer"
              >
                Appliquer
              </Button>
              <Badge
                variant="outline"
                className="h-6 px-2 text-[10px] font-mono font-semibold border-blue-500/30 bg-blue-500/5 text-blue-700 dark:text-blue-400"
              >
                {formatDate(customStartDate)} → {formatDate(customEndDate)}
              </Badge>
            </div>
          </div>
        )}
      </div>

      {/* Zone Corps Défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-1 space-y-6">

      {/* LIGNE 1 : Grille de 6 Cartes KPIs Exécutives */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        {/* 1. Chiffre d'Affaires Encaissé */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-2">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-emerald-600 flex items-center gap-1.5 whitespace-nowrap">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" /> CA Encaissé
            </CardDescription>
            <CardTitle
              className={`${getKpiAmountSizeClass(formattedTotalRevenu)} text-foreground tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline`}
            >
              <span>{formattedTotalRevenu}</span>
              <span className="text-[10px] font-semibold text-muted-foreground ml-1 font-sans">FCFA</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            <p className="text-[10px] text-muted-foreground uppercase font-medium tracking-tighter">
              {data.paidCount ?? 0} facture{(data.paidCount ?? 0) > 1 ? "s" : ""} soldée{(data.paidCount ?? 0) > 1 ? "s" : ""}
            </p>
          </CardContent>
        </Card>

        {/* 2. Trésorerie Nette (Livre) */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-1.5">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-indigo-600 flex items-center gap-1.5 whitespace-nowrap">
              <Wallet className="w-3.5 h-3.5 shrink-0" /> Trésorerie Nette
            </CardDescription>
            <CardTitle
              className={`${getKpiAmountSizeClass(formattedNetTreasury)} tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline ${
                (data.ledgerSummary?.netTreasury ?? 0) >= 0 ? "text-foreground" : "text-rose-600"
              }`}
            >
              <span>{formattedNetTreasury}</span>
              <span className="text-[10px] font-semibold text-muted-foreground ml-1 font-sans">FCFA</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            <div className="flex flex-col gap-0.5 text-[10px] font-semibold tabular-nums leading-tight">
              <div className="flex items-center justify-between whitespace-nowrap text-emerald-600 dark:text-emerald-400">
                <span className="text-[9px] uppercase text-muted-foreground font-medium">Entrées</span>
                <span className="font-mono tracking-tighter">
                  +<AnimatedNumber value={data.ledgerSummary?.totalIn ?? 0} formatter={formatNumberOnly} /> FCFA
                </span>
              </div>
              <div className="flex items-center justify-between whitespace-nowrap text-rose-600 dark:text-rose-400">
                <span className="text-[9px] uppercase text-muted-foreground font-medium">Sorties</span>
                <span className="font-mono tracking-tighter">
                  -<AnimatedNumber value={data.ledgerSummary?.totalOut ?? 0} formatter={formatNumberOnly} /> FCFA
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* 3. Créances à Recouvrer */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-2">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-red-500 flex items-center gap-1.5 whitespace-nowrap">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" /> Créances à Recouvrer
            </CardDescription>
            <CardTitle
              className={`${getKpiAmountSizeClass(formattedPendingRevenue)} text-red-500 tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline`}
            >
              <span>{formattedPendingRevenue}</span>
              <span className="text-[10px] font-semibold text-muted-foreground ml-1 font-sans">FCFA</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            <p className="text-[10px] text-muted-foreground uppercase font-medium tracking-tighter">
              {(data.unpaidCount ?? 0) + (data.partiallyPaidCount ?? 0)} facture{((data.unpaidCount ?? 0) + (data.partiallyPaidCount ?? 0)) > 1 ? "s" : ""} en attente
            </p>
          </CardContent>
        </Card>

        {/* 4. Devis en Attente */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-2">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-blue-500 flex items-center gap-1.5 whitespace-nowrap">
              <ScrollText className="w-3.5 h-3.5 shrink-0" /> Devis En Attente
            </CardDescription>
            <CardTitle className="text-lg lg:text-xl 2xl:text-2xl font-bold text-blue-500 tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline">
              <span><AnimatedNumber value={data.pendingQuotesCount ?? 0} /></span>
              <span className="text-xs font-semibold text-muted-foreground ml-1.5 font-sans">devis</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            <p
              className="text-[10px] text-muted-foreground uppercase font-medium whitespace-nowrap tabular-nums"
              title={`${formatCurrency(data.quotesPipelineAmount?.ttc ?? (data as any).pendingQuotesAmount ?? 0)} TTC (${formatCurrency(data.quotesPipelineAmount?.ht ?? 0)} HT)`}
            >
              {formattedQuotesPipelineTtc} FCFA TTC
            </p>
          </CardContent>
        </Card>

        {/* 5. Valeur du Stock */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-2">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-amber-600 flex items-center gap-1.5 whitespace-nowrap">
              <Package className="w-3.5 h-3.5 shrink-0" /> Valeur du Stock
            </CardDescription>
            <CardTitle
              className={`${getKpiAmountSizeClass(formattedStockValue)} text-foreground tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline`}
            >
              <span>{formattedStockValue}</span>
              <span className="text-[10px] font-semibold text-muted-foreground ml-1 font-sans">FCFA</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            {lowStockAlertCount > 0 ? (
              <p className="text-[10px] text-amber-600 font-semibold uppercase tracking-tighter flex items-center gap-1 whitespace-nowrap">
                <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                {lowStockAlertCount} alerte{lowStockAlertCount > 1 ? "s" : ""} ({data.stockMetrics?.trackedCount ?? 0} suivis)
              </p>
            ) : (
              <p className="text-[10px] text-muted-foreground uppercase font-medium tracking-tighter">
                {data.stockMetrics?.trackedCount ?? 0} article{(data.stockMetrics?.trackedCount ?? 0) > 1 ? "s" : ""} suivi{(data.stockMetrics?.trackedCount ?? 0) > 1 ? "s" : ""}
              </p>
            )}
          </CardContent>
        </Card>

        {/* 6. Prévision +30 Jours */}
        <Card className="bg-card border-border shadow-sm flex flex-col justify-between overflow-hidden py-3.5 gap-2">
          <CardHeader className="px-3.5 py-0 pb-1">
            <CardDescription className="uppercase text-[10px] font-semibold tracking-widest text-teal-600 flex items-center gap-1.5 whitespace-nowrap">
              <TrendingUp className="w-3.5 h-3.5 shrink-0" /> Prévision +30 Jours
            </CardDescription>
            <CardTitle
              className={`${getKpiAmountSizeClass(formattedForecast30d)} text-teal-600 tracking-normal whitespace-nowrap tabular-nums mt-1 font-sans flex items-baseline`}
            >
              <span>{formattedForecast30d}</span>
              <span className="text-[10px] font-semibold text-muted-foreground ml-1 font-sans">FCFA</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3.5 py-0">
            <div className="flex items-center justify-between gap-1 whitespace-nowrap">
              <span className="text-[10px] text-muted-foreground tracking-tighter">
                Atterrissage :
              </span>
              <Badge variant="outline" className="text-[9px] font-bold py-0 px-1 border-teal-500/40 text-teal-600 bg-teal-500/5 tabular-nums font-mono tracking-tighter">
                <AnimatedNumber value={data.forecastMetrics?.projectedNetCash30d ?? 0} formatter={formatNumberOnly} /> FCFA
              </Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* LIGNE 2 : Graphiques Analytiques & Prévisions */}
      <DashboardRevenueChart
        cashflowSeries={data.cashflowSeries}
        revenueData={data.revenueData}
        paymentMethodData={data.paymentMethods || data.paymentMethodData}
        paymentMethods={data.paymentMethods || data.paymentMethodData}
        totalRevenue={totalRevenu}
        forecastMetrics={data.forecastMetrics}
        formatYAxis={formatYAxis}
        period={period}
        customStartDate={customStartDate}
        customEndDate={customEndDate}
      />

      {/* LIGNE 3 : Top Clients, État des Stocks & Performance Opérateurs — ZÉRO COUPURE CSS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Carte 1 : Top Clients */}
        <Card className="border-border shadow-sm h-auto min-h-[280px] flex flex-col justify-start gap-3">
          <CardHeader className="flex flex-row items-center justify-between shrink-0 pb-1">
            <div>
              <CardTitle className="text-md font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600" /> Top Clients
              </CardTitle>
              <CardDescription className="text-[10px] uppercase font-medium tracking-widest mt-0.5">
                Contributeurs majeurs au CA
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2.5">
              {(data?.topClients || []).map((client, index: number) => (
                <div
                  key={index}
                  className="flex items-center justify-between gap-2.5 p-2.5 rounded-lg bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0 flex-1">
                    <div className="w-7 h-7 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600 font-bold text-xs tabular-nums shrink-0">
                      {index + 1}
                    </div>
                    <span className="text-xs font-semibold line-clamp-2 leading-tight min-w-0 flex-1" title={client.clientName}>
                      {client.clientName}
                    </span>
                  </div>
                  <p className="text-xs font-bold tabular-nums shrink-0 font-mono whitespace-nowrap text-right">
                    {formatNumberOnly(client.totalRevenue)}{" "}
                    <span className="text-[9px] font-semibold text-muted-foreground font-sans">FCFA</span>
                  </p>
                </div>
              ))}
              {(!data?.topClients || data.topClients.length === 0) && (
                <div className="text-center py-8">
                  <p className="text-xs text-muted-foreground italic">Aucun client enregistré</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Carte 2 : État des Stocks & Alertes */}
        <Card className="border-border shadow-sm h-auto min-h-[280px] flex flex-col justify-start gap-3">
          <CardHeader className="flex flex-row items-center justify-between shrink-0 pb-1">
            <div>
              <CardTitle className="text-md font-semibold flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-600" /> État des Stocks &amp; Alertes
              </CardTitle>
              <CardDescription className="text-[10px] uppercase font-medium tracking-widest mt-0.5">
                Articles prioritaires sous surveillance
              </CardDescription>
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="text-xs h-7 px-2 font-medium text-muted-foreground hover:text-foreground"
              onClick={() => onNavigate("stock")}
            >
              Gérer <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </CardHeader>
          <CardContent className="pt-0">
            <div className="space-y-2.5">
              {(data?.stockMetrics?.lowStockItems || []).map((item) => {
                const isOutOfStock = Number(item.stockQuantity) <= 0
                const isLowStock = !isOutOfStock && Number(item.stockQuantity) <= Number(item.minStockAlert)
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <span className="text-xs font-bold block truncate" title={item.physicalTitle || item.name}>
                        {item.physicalTitle || item.name}
                      </span>
                      <span className="text-[9px] text-muted-foreground uppercase font-semibold tabular-nums">
                        Stock : {item.stockQuantity} · Seuil : {item.minStockAlert}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isOutOfStock ? (
                        <Badge variant="destructive" className="text-[10px] uppercase font-bold py-0.5 px-2">
                          Rupture
                        </Badge>
                      ) : isLowStock ? (
                        <Badge className="bg-amber-500/10 text-amber-600 border border-amber-300 text-[10px] uppercase font-bold py-0.5 px-2">
                          Alerte
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px] uppercase font-semibold py-0.5 px-2">
                          OK
                        </Badge>
                      )}
                    </div>
                  </div>
                )
              })}
              {(!data?.stockMetrics?.lowStockItems || data.stockMetrics.lowStockItems.length === 0) && (
                <div className="text-center py-8">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/40 mx-auto mb-1.5" />
                  <p className="text-xs text-muted-foreground font-medium">Tous les stocks sont à niveau optimal</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Carte 3 : Performance Opérateurs */}
        <Card className="border-border shadow-sm h-auto min-h-[280px] flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <CardHeader className="flex flex-row items-center justify-between shrink-0 pb-1">
              <div>
                <CardTitle className="text-md font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-indigo-600" /> Performance Opérateurs
                </CardTitle>
                <CardDescription className="text-[10px] uppercase font-medium tracking-widest mt-0.5">
                  Volume et Revenus par compte
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-2.5">
              {(data?.userPerformance || []).map((u) => {
                const displayName = formatOperatorFullName(u.name)
                const sharePercent =
                  teamTotalRevenue > 0 ? Math.min(100, Math.round((Number(u.totalRevenue || 0) / teamTotalRevenue) * 100)) : 0
                return (
                  <div
                    key={u.name}
                    className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-indigo-500/10 flex items-center justify-center text-indigo-600 font-bold text-xs shrink-0">
                          {displayName[0]?.toUpperCase() || "U"}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold block truncate" title={displayName}>
                            {displayName}
                          </span>
                          <span className="text-[9px] text-muted-foreground uppercase font-semibold tabular-nums block">
                            Opérateur • {u.docsCount} document{u.docsCount > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 whitespace-nowrap">
                        <p className="text-xs font-bold tabular-nums font-mono">
                          {formatNumberOnly(u.totalRevenue)}{" "}
                          <span className="text-[9px] font-semibold text-muted-foreground font-sans">FCFA</span>
                        </p>
                        <span className="text-[9px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
                          {sharePercent}% de l&apos;équipe
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-indigo-500/15 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 rounded-full transition-all duration-500"
                        style={{ width: `${sharePercent}%` }}
                      />
                    </div>
                  </div>
                )
              })}
              {(!data?.userPerformance || data.userPerformance.length === 0) && (
                <div className="text-center py-8">
                  <Users className="w-8 h-8 text-muted-foreground/30 mx-auto mb-1.5" />
                  <p className="text-xs text-muted-foreground italic">Profil administrateur unique actif</p>
                </div>
              )}
            </CardContent>
          </div>

          {data?.userPerformance && data.userPerformance.length > 0 && (
            <div className="mx-6 mb-1 px-3 py-2 rounded-lg bg-indigo-500/5 border border-indigo-500/20 flex items-center justify-between text-[11px]">
              <span className="font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300">
                Total Équipe ({teamTotalDocs} docs)
              </span>
              <span className="font-bold font-sans tabular-nums text-indigo-700 dark:text-indigo-300">
                {formatNumberOnly(teamTotalRevenue)} FCFA
              </span>
            </div>
          )}
        </Card>
      </div>

      {/* Activités Récentes */}
      <DashboardActivityTimeline
        activityTimeline={data.activityTimeline}
        onNavigate={onNavigate}
      />

      {/* Raccourcis d'action */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Button
          className="h-12 text-sm font-semibold gap-2 shadow-sm"
          onClick={() => onNavigate("new-invoice")}
        >
          <FileText className="w-4 h-4" /> Nouvelle Facture
        </Button>
        <Button
          variant="outline"
          className="h-12 text-sm font-semibold gap-2 border-border shadow-sm"
          onClick={() => onNavigate("new-user")}
        >
          <Users className="w-4 h-4" /> Gérer les Utilisateurs
        </Button>
        <Button
          variant="secondary"
          className="h-12 text-sm font-semibold gap-2 shadow-sm"
          onClick={() => onNavigate("audit")}
        >
          <ScrollText className="w-4 h-4" /> Journal d&apos;Audit
        </Button>
      </div>
    </div>
    </div>
  )
}
