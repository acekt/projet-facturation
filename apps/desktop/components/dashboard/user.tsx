"use client"

import * as React from "react"
import { useCallback, useEffect, useRef, useState } from "react"
import { FileText, Clock, AlertCircle, ArrowUpRight, CheckCircle, TrendingUp, BarChart2, Inbox } from "lucide-react"
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from "recharts"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Button } from "@workspace/ui/components/button"
import { getDashboardMetrics } from "@/app/actions/dashboard.actions"
import { DashboardLoadError } from "@/components/dashboard/DashboardLoadError"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { StatTile } from "@/components/features/common/StatTile"
import { useStore } from "@/lib/store"
import type { DashboardMetricsResponse } from "@/lib/types/api"
import { formatCurrency } from "@/lib/utils"
import { formatCompactAmount } from "@/lib/utils/dashboard-period"

interface DashboardUserProps {
  onNavigate: (page: string) => void
}

type DashboardPeriod = "month" | "quarter" | "year" | "all"

const PERIOD_OPTIONS: Array<{ value: DashboardPeriod; label: string }> = [
  { value: "month", label: "30 jours" },
  { value: "quarter", label: "Trimestre" },
  { value: "year", label: "Année" },
  { value: "all", label: "Tout" },
]

const PERIOD_TEXT: Record<DashboardPeriod, { scope: string; comparedTo: string }> = {
  month: { scope: "30 derniers jours", comparedTo: "par rapport aux 30 jours précédents" },
  quarter: { scope: "13 dernières semaines", comparedTo: "par rapport aux 13 semaines précédentes" },
  year: { scope: "Depuis le 1er janvier", comparedTo: "par rapport à la même période de l'an dernier" },
  all: { scope: "Toutes les années", comparedTo: "" },
}

export function DashboardUser({ onNavigate }: DashboardUserProps) {
  const [isMounted, setIsMounted] = useState(false)
  const [period, setPeriod] = useState<DashboardPeriod>("month")
  const [loadError, setLoadError] = useState<string | null>(null)
  const isDataLoaded = useStore((state) => state.isDataLoaded)
  const invoicesCount = useStore((state) => state.invoices.length)
  const paymentsCount = useStore((state) => state.payments.length)
  const quotesCount = useStore((state) => state.quotes.length)
  const [metrics, setMetrics] = useState<DashboardMetricsResponse | null>(() => {
    const state = useStore.getState()
    return state.dashboardCache?.month?.data ?? state.dashboardMetrics ?? null
  })
  // Numéro de la dernière demande : une réponse lente ne remplace pas celle de la période choisie ensuite.
  const requestIdRef = useRef(0)

  const load = useCallback(async (selected: DashboardPeriod) => {
    const requestId = ++requestIdRef.current
    const cached = useStore.getState().dashboardCache?.[selected]
    if (cached?.data) setMetrics(cached.data)
    try {
      const res = await getDashboardMetrics(selected)
      if (requestId !== requestIdRef.current) return
      if (!res.success || !res.data) throw new Error(res.success ? "réponse vide" : res.error)
      setLoadError(null)
      setMetrics(res.data)
      useStore.getState().setDashboardCacheEntry(selected, res.data)
      if (selected === "month") useStore.getState().setDashboardMetrics(res.data)
    } catch (err) {
      console.error("[Dashboard User] Error fetching metrics:", err instanceof Error ? err.message : err)
      // Les derniers chiffres connus restent affichés : des zéros passeraient pour de vrais résultats.
      if (requestId === requestIdRef.current) setLoadError("Vos indicateurs n'ont pas pu être actualisés.")
    }
  }, [])

  useEffect(() => setIsMounted(true), [])

  useEffect(() => {
    void load(period)
  }, [period, invoicesCount, paymentsCount, quotesCount, load])

  useEffect(() => {
    const onRefresh = () => void load(period)
    window.addEventListener("facturier:data-refresh", onRefresh)
    return () => window.removeEventListener("facturier:data-refresh", onRefresh)
  }, [period, load])

  if (!isMounted || !isDataLoaded) {
    return (
      <div className="flex h-64 items-center justify-center text-muted-foreground font-medium">
        Chargement de votre espace…
      </div>
    )
  }

  const series = (metrics?.cashflowSeries ?? []).map((p) => ({ label: p.label, collected: Number(p.collected ?? 0) }))
  const hasCollected = series.some((p) => p.collected > 0)
  const growth = metrics?.growthPercent ?? null
  const activity = metrics?.activityTimeline ?? []

  const kpis = [
    {
      label: "Mes devis en attente",
      hint: "Envoyés, encore valables",
      value: metrics?.pendingQuotesCount,
      icon: FileText,
      tone: "primary" as const,
    },
    {
      label: "Factures soldées",
      hint: PERIOD_TEXT[period].scope,
      value: metrics?.paidCount,
      icon: CheckCircle,
      tone: "success" as const,
    },
    {
      label: "Paiements partiels",
      hint: "Il reste un montant à encaisser",
      value: metrics?.partiallyPaidCount,
      icon: Clock,
      tone: "warning" as const,
    },
    {
      label: "Factures non payées",
      hint: "Aucun paiement reçu",
      value: metrics?.unpaidCount,
      icon: AlertCircle,
      tone: "danger" as const,
    },
  ]

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* En-tête fixe */}
      <div className="shrink-0 pb-3 border-b border-border bg-background z-10 space-y-2.5">
        <PageHeader
          title="Tableau de bord"
          description="Suivez vos factures, vos devis et vos encaissements"
          actions={<SegmentedControl label="Période" options={PERIOD_OPTIONS} value={period} onChange={setPeriod} />}
        />
        {loadError && <DashboardLoadError message={loadError} onRetry={() => void load(period)} />}
      </div>

      {/* Corps défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-1 space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {kpis.map((kpi) => (
            <StatTile key={kpi.label} {...kpi} />
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <Card className="lg:col-span-2 border-border shadow-sm">
            <CardHeader>
              <CardTitle className="text-md font-semibold flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary" aria-hidden="true" /> Mes encaissements
              </CardTitle>
              <CardDescription className="text-xs">
                Paiements reçus sur vos factures, en FCFA · {PERIOD_TEXT[period].scope}
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!hasCollected ? (
                <div className="flex flex-col items-center justify-center h-[280px] border border-dashed rounded-lg text-muted-foreground text-center p-6">
                  <BarChart2 className="w-8 h-8 text-muted-foreground/40 mb-2" aria-hidden="true" />
                  <p className="text-sm font-medium">Aucun paiement reçu sur cette période</p>
                </div>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <AreaChart data={series} margin={{ top: 10, right: 14, left: 0, bottom: 8 }}>
                    <defs>
                      <linearGradient id="colorCollectedUser" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#88888820" />
                    <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 10, fontWeight: 700 }} dy={6} />
                    <YAxis
                      width={48}
                      domain={[0, "auto"]}
                      axisLine={false}
                      tickLine={false}
                      tick={{ fontSize: 10, fontWeight: 700 }}
                      tickFormatter={formatCompactAmount}
                    />
                    <Tooltip
                      cursor={{ stroke: "#94a3b8", strokeWidth: 1, strokeDasharray: "4 4" }}
                      content={({ active, payload, label }: any) =>
                        active && payload?.length ? (
                          <div className="bg-popover text-popover-foreground border border-border shadow-lg rounded-lg p-3 text-xs space-y-1">
                            <p className="font-semibold text-xs text-muted-foreground">{label}</p>
                            <p className="font-semibold text-emerald-600 tabular-nums">{formatCurrency(payload[0]?.value ?? 0)}</p>
                          </div>
                        ) : null
                      }
                    />
                    <Area
                      type="monotone"
                      dataKey="collected"
                      name="Encaissements"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorCollectedUser)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              )}
            </CardContent>
          </Card>

          <Card className="border-border shadow-sm">
            <CardHeader>
              <CardTitle className="text-md font-semibold">Mes résultats</CardTitle>
              <CardDescription className="text-xs">{PERIOD_TEXT[period].scope}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="p-3 rounded-lg bg-secondary/30 border border-border/50">
                <p className="text-xs text-muted-foreground">Encaissé</p>
                <p className="text-lg font-semibold tabular-nums mt-0.5">{metrics ? formatCurrency(metrics.totalRevenue ?? 0) : "—"}</p>
                {period !== "all" && (
                  <p className="text-xs text-muted-foreground mt-1">
                    {growth === null ? (
                      "Pas de période comparable"
                    ) : (
                      <>
                        <span
                          className={`font-semibold tabular-nums ${
                            growth > 0 ? "text-emerald-600" : growth < 0 ? "text-red-600 dark:text-red-500" : "text-foreground"
                          }`}
                        >
                          {formatSignedPercent(growth)}
                        </span>{" "}
                        {PERIOD_TEXT[period].comparedTo}
                      </>
                    )}
                  </p>
                )}
              </div>
              <div className="p-3 rounded-lg bg-secondary/30 border border-border/50">
                <p className="text-xs text-muted-foreground">Reste à encaisser</p>
                <p className="text-lg font-semibold tabular-nums mt-0.5">{metrics ? formatCurrency(metrics.pendingRevenue ?? 0) : "—"}</p>
                {(metrics?.overdueRevenue ?? 0) > 0 && (
                  <p className="text-xs font-medium text-red-600 dark:text-red-500 mt-1">
                    dont {formatCurrency(metrics?.overdueRevenue ?? 0)} en retard
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="border-border shadow-sm overflow-hidden pb-0 gap-0">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border/50">
            <div>
              <CardTitle className="text-md font-semibold">Mon activité récente</CardTitle>
              <CardDescription className="text-xs">Vos dernières actions dans l&apos;application</CardDescription>
            </div>
            <Button variant="ghost" size="sm" className="text-xs h-7 px-2 font-medium" onClick={() => onNavigate("invoices")}>
              Voir les factures <ArrowUpRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            {activity.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 gap-2 text-center text-muted-foreground">
                <Inbox className="w-8 h-8 opacity-40" aria-hidden="true" />
                <p className="text-sm font-medium">Aucune action enregistrée pour le moment</p>
              </div>
            ) : (
              <ul className="divide-y divide-border/50">
                {activity.map((log) => (
                  <li key={log.id} className="flex items-center justify-between gap-4 px-6 py-3">
                    <p className="text-sm min-w-0">{log.action}</p>
                    <span className="text-xs text-muted-foreground tabular-nums whitespace-nowrap shrink-0">{log.time}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function formatSignedPercent(value: number): string {
  const text = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(Math.abs(value))
  return `${value > 0 ? "+" : value < 0 ? "−" : ""}${text}\u00a0%`
}
