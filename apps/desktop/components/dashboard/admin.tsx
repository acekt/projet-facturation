"use client"

import { getDashboardMetrics } from "@/app/actions/dashboard.actions"
import * as React from "react"
import { useState, useEffect, useCallback, useRef } from "react"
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
import { formatCurrency, formatDate, formatNumberOnly, getInitials, getLocalTodayIso } from "@/lib/utils"
import { daysInBounds } from "@/lib/utils/dashboard-period"
import { useActivityYears } from "@/lib/hooks/useActivityYears"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { StatTile } from "@/components/features/common/StatTile"
import { DashboardLoadError } from "@/components/dashboard/DashboardLoadError"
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

const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: React.ReactNode }> = [
  { value: "month", label: "30 jours" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Année" },
  { value: "all", label: "Tout" },
  {
    value: "custom",
    label: (
      <>
        <CalendarRange className="w-3.5 h-3.5" aria-hidden="true" />
        Personnalisé
      </>
    ),
  },
]

/** Au-delà, une plage personnalisée est presque toujours une faute de frappe (année à deux chiffres, 2206…). */
const MAX_CUSTOM_DAYS = 366 * 30

/** Clé unique du cache d'une période (la même pour l'écriture, la lecture et le préchargement de DataSync). */
function periodCacheKey(period: DashboardPeriod, start: string, end: string): string {
  return period === "custom" ? `custom:${start}:${end}` : period
}

/** Le montage déclenche plusieurs demandes identiques ; au-delà de ce délai, on relit toujours la base. */
const DEDUPE_WINDOW_MS = 1_500

const plural = (count: number) => (count > 1 ? "s" : "")

/** Montant d'un indicateur : la taille baisse pour les grands montants, six cartes tenant sur une ligne. */
function KpiAmount({ text }: { text: string }) {
  return (
    <span className={text.length >= 10 ? "text-lg 2xl:text-xl" : "text-xl 2xl:text-2xl"}>
      {text}
      <span className="ml-1 text-xs font-semibold text-muted-foreground">FCFA</span>
    </span>
  )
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
        collectionRate: null,
        quoteConversionRate: null,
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
      collectionRate: null,
      quoteConversionRate: null,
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
  const years = useActivityYears()
  // Par défaut : l'exercice en cours (« 2025 » était écrit en dur).
  const [customRange, setCustomRange] = useState(() => {
    const year = getLocalTodayIso().slice(0, 4)
    return { start: `${year}-01-01`, end: `${year}-12-31` }
  })
  const [draftStartDate, setDraftStartDate] = useState<string>(customRange.start)
  const [draftEndDate, setDraftEndDate] = useState<string>(customRange.end)
  const [rangeError, setRangeError] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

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

  // Numéro de la dernière demande : une réponse lente ne doit pas remplacer celle de la période choisie ensuite.
  const requestIdRef = useRef(0)

  const fetchMetrics = useCallback(
    async (selectedPeriod: DashboardPeriod, start: string, end: string, forceRefresh = false) => {
      const cacheKey = periodCacheKey(selectedPeriod, start, end)
      const requestId = ++requestIdRef.current
      const cachedEntry = useStore.getState().dashboardCache?.[cacheKey]
      if (cachedEntry?.data) {
        // Affichage immédiat de la dernière valeur connue, puis relecture en arrière-plan.
        setData(normalizeDashboardData(cachedEntry.data))
        setLoadError(null)
        if (!forceRefresh && Date.now() - cachedEntry.fetchedAt < DEDUPE_WINDOW_MS) return
      }

      try {
        const res =
          selectedPeriod === "custom"
            ? await getDashboardMetrics("custom", start, end)
            : await getDashboardMetrics(selectedPeriod)
        if (requestId !== requestIdRef.current) return
        if (!res.success || !res.data) {
          console.warn("[Dashboard Admin] API returned error:", res.success ? "réponse vide" : res.error)
          setLoadError("Les indicateurs n'ont pas pu être actualisés.")
          return
        }
        setLoadError(null)
        setData(normalizeDashboardData(res.data))
        setDashboardCacheEntry(cacheKey, res.data)
        if (selectedPeriod === "month") setDashboardMetrics(res.data)
      } catch (err: unknown) {
        console.error("[Dashboard Admin] Failed to fetch metrics:", err)
        if (requestId === requestIdRef.current) setLoadError("Les indicateurs n'ont pas pu être actualisés.")
      }
    },
    [setDashboardMetrics, setDashboardCacheEntry]
  )

  useEffect(() => {
    setIsMounted(true)
  }, [])

  // Le préchargement (DataSync) a déposé les indicateurs du mois : les afficher sans attendre la relecture.
  useEffect(() => {
    if (period === "month" && cachedDashboardMetrics) setData(normalizeDashboardData(cachedDashboardMetrics))
  }, [cachedDashboardMetrics, period])

  useEffect(() => {
    void fetchMetrics(period, customRange.start, customRange.end, false)
  }, [period, customRange, invoicesCount, paymentsCount, quotesCount, fetchMetrics])

  useEffect(() => {
    const onRefresh = () => {
      void fetchMetrics(period, customRange.start, customRange.end, true)
    }
    window.addEventListener("facturier:data-refresh", onRefresh)
    return () => window.removeEventListener("facturier:data-refresh", onRefresh)
  }, [period, customRange, fetchMetrics])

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

  const paidCount = data?.paidCount ?? 0
  const pendingCount = (data?.unpaidCount ?? 0) + (data?.partiallyPaidCount ?? 0)
  const trackedCount = data?.stockMetrics?.trackedCount ?? 0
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

  // La carte annonce les articles à surveiller : ceux dont le stock est suffisant n'y ont pas leur place.
  const stockToWatch = (data?.stockMetrics?.lowStockItems || []).filter(
    (item) => Number(item.stockQuantity) <= Math.max(0, Number(item.minStockAlert) || 0)
  )
  const teamTotalDocs = (data?.userPerformance || []).reduce((acc, u) => acc + Number(u.docsCount || 0), 0)
  const teamTotalRevenue = (data?.userPerformance || []).reduce((acc, u) => acc + Number(u.totalRevenue || 0), 0)

  const applyCustomRange = (start: string, end: string) => {
    setDraftStartDate(start)
    setDraftEndDate(end)
    setRangeError(null)
    setCustomRange({ start, end })
  }

  const handleApplyCustomRange = () => {
    if (!draftStartDate || !draftEndDate) {
      setRangeError("Indiquez une date de début et une date de fin.")
      return
    }
    const [start, end] = draftStartDate <= draftEndDate ? [draftStartDate, draftEndDate] : [draftEndDate, draftStartDate]
    if (daysInBounds({ start, end }) > MAX_CUSTOM_DAYS) {
      setRangeError("Plage trop longue : vérifiez l'année saisie.")
      return
    }
    applyCustomRange(start, end)
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Zone Haute Fixe : En-tête exécutif & Filtre temporel */}
      <div className="shrink-0 pb-3 border-b border-border bg-background z-10 space-y-2.5">
        <PageHeader
          title="Tableau de bord"
          description="Suivez l'activité et la trésorerie de l'entreprise"
          actions={<SegmentedControl label="Période" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />}
        />

        {loadError && (
          <DashboardLoadError
            message={loadError}
            onRetry={() => void fetchMetrics(period, customRange.start, customRange.end, true)}
          />
        )}

        {/* Barre de sélection de période personnalisée (Choix rapide d'exercice + Du ... Au ...) */}
        {period === "custom" && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 px-3 py-2 rounded-lg bg-secondary/40 border border-border/80 text-xs">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-medium text-muted-foreground mr-1">
                Exercice
              </span>
              {years.map((yr) => {
                const isYearSelected = customRange.start === `${yr}-01-01` && customRange.end === `${yr}-12-31`
                return (
                  <button
                    key={yr}
                    type="button"
                    aria-pressed={isYearSelected}
                    onClick={() => applyCustomRange(`${yr}-01-01`, `${yr}-12-31`)}
                    className={`h-8 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer border ${
                      isYearSelected
                        ? "bg-primary text-primary-foreground border-primary shadow-xs"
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
                <span className="font-medium text-muted-foreground">Du</span>
                <DatePicker
                  value={draftStartDate}
                  onChange={setDraftStartDate}
                  className="h-8 w-[150px] px-2 text-xs tabular-nums bg-background border-border"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-medium text-muted-foreground">au</span>
                <DatePicker
                  value={draftEndDate}
                  onChange={setDraftEndDate}
                  className="h-8 w-[150px] px-2 text-xs tabular-nums bg-background border-border"
                />
              </div>
              <Button
                size="sm"
                onClick={handleApplyCustomRange}
                className="h-8 px-3 text-xs font-semibold cursor-pointer"
              >
                Appliquer
              </Button>
              <Badge
                variant="outline"
                className="h-8 px-2.5 text-xs font-medium tabular-nums border-primary/30 bg-primary/5 text-primary"
              >
                {formatDate(customRange.start)} → {formatDate(customRange.end)}
              </Badge>
            </div>
            {rangeError && (
              <p role="alert" className="basis-full text-xs font-medium text-destructive">
                {rangeError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Zone Corps Défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-1 space-y-6">

      {/* LIGNE 1 : Grille de 6 Cartes KPIs Exécutives */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3.5">
        <StatTile
          label="CA encaissé"
          icon={ShieldCheck}
          tone="success"
          value={<KpiAmount text={formattedTotalRevenu} />}
          hint={`${paidCount} facture${plural(paidCount)} soldée${plural(paidCount)}`}
        />
        <StatTile
          label="Trésorerie nette"
          icon={Wallet}
          tone={(data.ledgerSummary?.netTreasury ?? 0) < 0 ? "danger" : "default"}
          value={<KpiAmount text={formattedNetTreasury} />}
          hint={
            <span className="flex flex-col gap-0.5 tabular-nums">
              <span className="flex items-center justify-between gap-1 whitespace-nowrap">
                Entrées
                <span className="font-medium text-emerald-600 dark:text-emerald-400">
                  <AnimatedNumber value={data.ledgerSummary?.totalIn ?? 0} formatter={(n) => `${n > 0 ? "+" : ""}${formatNumberOnly(n)}`} />
                </span>
              </span>
              <span className="flex items-center justify-between gap-1 whitespace-nowrap">
                Sorties
                <span className="font-medium text-red-600 dark:text-red-400">
                  <AnimatedNumber value={data.ledgerSummary?.totalOut ?? 0} formatter={(n) => `${n > 0 ? "−" : ""}${formatNumberOnly(n)}`} />
                </span>
              </span>
            </span>
          }
        />
        <StatTile
          label="À recouvrer"
          icon={AlertCircle}
          tone={pendingCount > 0 ? "danger" : "default"}
          value={<KpiAmount text={formattedPendingRevenue} />}
          hint={`${pendingCount} facture${plural(pendingCount)} en attente`}
        />
        <StatTile
          label="Devis en attente"
          icon={ScrollText}
          value={
            <span className="text-xl 2xl:text-2xl">
              <AnimatedNumber value={data.pendingQuotesCount ?? 0} />
            </span>
          }
          hint={
            <span
              className="tabular-nums"
              title={`${formatCurrency(data.quotesPipelineAmount?.ttc ?? 0)} TTC (${formatCurrency(data.quotesPipelineAmount?.ht ?? 0)} HT)`}
            >
              {formattedQuotesPipelineTtc} FCFA TTC
            </span>
          }
        />
        <StatTile
          label="Valeur du stock"
          icon={Package}
          tone="primary"
          value={<KpiAmount text={formattedStockValue} />}
          hint={
            <>
              {`${trackedCount} article${plural(trackedCount)} suivi${plural(trackedCount)}`}
              {lowStockAlertCount > 0 && (
                <span className="font-medium text-amber-600 dark:text-amber-400">{`, ${lowStockAlertCount} alerte${plural(lowStockAlertCount)}`}</span>
              )}
            </>
          }
        />
        <StatTile
          label="Prévision 30 jours"
          icon={TrendingUp}
          value={<KpiAmount text={formattedForecast30d} />}
          hint={
            <span className="flex flex-col gap-0.5">
              Encaissements attendus
              <span className="flex items-center justify-between gap-1 whitespace-nowrap" title="Trésorerie nette, encaissements attendus et devis probables, moins les dépenses moyennes">
                Solde prévu
                <span className="font-medium text-foreground tabular-nums">
                  <AnimatedNumber value={data.forecastMetrics?.projectedNetCash30d ?? 0} formatter={formatNumberOnly} />
                </span>
              </span>
            </span>
          }
        />
      </div>

      {/* LIGNE 2 : Graphiques Analytiques & Prévisions */}
      <DashboardRevenueChart
        cashflowSeries={data.cashflowSeries}
        revenueData={data.revenueData}
        paymentMethodData={data.paymentMethods || data.paymentMethodData}
        paymentMethods={data.paymentMethods || data.paymentMethodData}
        totalRevenue={totalRevenu}
        forecastMetrics={data.forecastMetrics}
        period={period}
        customStartDate={customRange.start}
        customEndDate={customRange.end}
      />

      {/* LIGNE 3 : Top Clients, État des Stocks & Performance Opérateurs — ZÉRO COUPURE CSS */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Carte 1 : Top Clients */}
        <Card className="border-border shadow-sm h-auto min-h-[280px] flex flex-col justify-start gap-3">
          <CardHeader className="flex flex-row items-center justify-between shrink-0 pb-1">
            <div>
              <CardTitle className="text-md font-semibold flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-primary" aria-hidden="true" /> Meilleurs clients
              </CardTitle>
              <CardDescription className="text-xs">
                Chiffre d&apos;affaires facturé sur la période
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
                    <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-xs tabular-nums shrink-0">
                      {index + 1}
                    </div>
                    <span className="text-xs font-semibold line-clamp-2 leading-tight min-w-0 flex-1" title={client.clientName}>
                      {client.clientName}
                    </span>
                  </div>
                  <p className="text-xs font-bold tabular-nums shrink-0 whitespace-nowrap text-right">
                    {formatNumberOnly(client.totalRevenue)}{" "}
                    <span className="text-xs font-normal text-muted-foreground">FCFA</span>
                  </p>
                </div>
              ))}
              {(!data?.topClients || data.topClients.length === 0) && (
                <div className="text-center py-8">
                  <p className="text-sm text-muted-foreground">Aucune facture émise sur la période</p>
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
                <Package className="w-4 h-4 text-primary" aria-hidden="true" /> Stock à surveiller
              </CardTitle>
              <CardDescription className="text-xs">
                Articles en rupture ou sous le seuil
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
              {stockToWatch.map((item) => {
                const isOutOfStock = Number(item.stockQuantity) <= 0
                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1 pr-2">
                      <span className="text-xs font-bold block truncate" title={item.physicalTitle || item.name}>
                        {item.physicalTitle || item.name}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        Stock : {item.stockQuantity} · Seuil : {item.minStockAlert}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {isOutOfStock ? (
                        <Badge variant="destructive">
                          Rupture
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border border-amber-500/30">
                          Stock faible
                        </Badge>
                      )}
                    </div>
                  </div>
                )
              })}
              {stockToWatch.length === 0 && (
                <div className="text-center py-8">
                  <CheckCircle2 className="w-8 h-8 text-emerald-500/40 mx-auto mb-1.5" />
                  <p className="text-sm text-muted-foreground">Aucun article en rupture ou sous son seuil</p>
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
                  <Users className="w-4 h-4 text-primary" aria-hidden="true" /> Performance des opérateurs
                </CardTitle>
                <CardDescription className="text-xs">
                  Factures émises sur la période, nettes d&apos;avoirs
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-2.5">
              {(data?.userPerformance || []).map((u, index) => {
                const displayName = (u.name || "").trim() || "Utilisateur"
                const sharePercent =
                  teamTotalRevenue > 0 ? Math.min(100, Math.round((Number(u.totalRevenue || 0) / teamTotalRevenue) * 100)) : 0
                return (
                  <div
                    key={`${u.name}-${index}`}
                    className="p-2.5 rounded-lg bg-secondary/30 border border-border/50 hover:bg-secondary/50 transition-colors space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary font-bold text-xs shrink-0">
                          {getInitials(displayName, "U")}
                        </div>
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold block truncate" title={displayName}>
                            {displayName}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums block">
                            {u.docsCount} facture{u.docsCount > 1 ? "s" : ""}
                          </span>
                        </div>
                      </div>
                      <div className="text-right shrink-0 whitespace-nowrap">
                        <p className="text-xs font-bold tabular-nums">
                          {formatNumberOnly(u.totalRevenue)}{" "}
                          <span className="text-xs font-normal text-muted-foreground">FCFA</span>
                        </p>
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {sharePercent} % de l&apos;équipe
                        </span>
                      </div>
                    </div>
                    <div className="w-full h-1.5 bg-primary/15 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-primary rounded-full transition-all duration-500"
                        style={{ width: `${sharePercent}%` }}
                      />
                    </div>
                  </div>
                )
              })}
              {(!data?.userPerformance || data.userPerformance.length === 0) && (
                <div className="text-center py-8">
                  <Users className="w-8 h-8 text-muted-foreground/30 mx-auto mb-1.5" />
                  <p className="text-sm text-muted-foreground">Aucun compte opérateur</p>
                </div>
              )}
            </CardContent>
          </div>

          {data?.userPerformance && data.userPerformance.length > 0 && (
            <div className="mx-6 mb-1 px-3 py-2 rounded-lg bg-primary/5 border border-primary/20 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-foreground">
                Total opérateurs ({teamTotalDocs} facture{teamTotalDocs > 1 ? "s" : ""})
              </span>
              <span className="font-bold tabular-nums text-foreground">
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
          <FileText className="w-4 h-4" /> Nouvelle facture
        </Button>
        <Button
          variant="outline"
          className="h-12 text-sm font-semibold gap-2 border-border shadow-sm"
          onClick={() => onNavigate("users")}
        >
          <Users className="w-4 h-4" /> Gérer les utilisateurs
        </Button>
        <Button
          variant="secondary"
          className="h-12 text-sm font-semibold gap-2 shadow-sm"
          onClick={() => onNavigate("audit")}
        >
          <ScrollText className="w-4 h-4" /> Journal d&apos;audit
        </Button>
      </div>
    </div>
    </div>
  )
}
