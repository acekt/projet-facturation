"use client"

import * as React from "react"
import { useState } from "react"
import { motion } from "framer-motion"
import { Activity, PieChart as PieIcon, BarChart2, TrendingUp } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { formatCurrency } from "@/lib/utils"
import { formatCompactAmount } from "@/lib/utils/dashboard-period"
import { useAnimatedNumber } from "@/lib/hooks/useAnimatedNumber"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import type { CashflowPoint, ForecastMetrics, PaymentMethodDistribution } from "@/lib/types/api"
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts"

const CANONICAL_METHODS = ["Virement", "Virement Bancaire", "Chèque", "Airtel Money", "Moov Money", "Espèces"] as const

export const METHOD_COLORS: Record<string, string> = {
  "Virement": "#f59e0b",
  "Virement Bancaire": "#f59e0b",
  "Chèque": "#8b5cf6",
  "Airtel Money": "#1d4ed8",
  "Moov Money": "#0d9488",
  "Espèces": "#e11d48",
}

const DEFAULT_PIE_COLORS = ["#f59e0b", "#8b5cf6", "#1d4ed8", "#0d9488", "#e11d48"]

const CHART_MODES = [
  { value: "cashflow", label: "Encaissé et dépensé" },
  { value: "revenue", label: "Facturé" },
] as const

interface DashboardRevenueChartProps {
  cashflowSeries?: CashflowPoint[]
  revenueData: Array<{ label: string; value: number; date?: string; revenue?: number }>
  paymentMethodData?: PaymentMethodDistribution[]
  paymentMethods?: PaymentMethodDistribution[]
  totalRevenue: number
  forecastMetrics?: ForecastMetrics
  period?: string
  customStartDate?: string
  customEndDate?: string
}

function AnimatedLegendItem({
  name,
  percentage,
  color,
}: {
  name: string
  percentage: number
  color: string
}) {
  const animatedPct = useAnimatedNumber(percentage)
  return (
    <div className="inline-flex items-center gap-1.5 text-[10px] font-bold text-foreground/90 whitespace-nowrap">
      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />
      <span>{name}</span>
      <span className="text-muted-foreground tabular-nums">({animatedPct} %)</span>
    </div>
  )
}

function AnimatedMetricRate({
  label,
  value,
  emptyHint,
  barColorClass,
  textColorClass,
}: {
  label: string
  /** null : rien à mesurer sur la période. On affiche « — » et la raison, pas 0 % ni 100 %. */
  value: number | null
  emptyHint: string
  barColorClass: string
  textColorClass: string
}) {
  const animatedValue = useAnimatedNumber(value ?? 0)
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground font-medium">{label}</span>
        <span className={`font-bold tabular-nums ${textColorClass}`}>
          {value === null ? <span className="font-medium text-muted-foreground" title={emptyHint}>—</span> : `${animatedValue} %`}
        </span>
      </div>
      <div className="w-full bg-secondary/80 rounded-full h-2 overflow-hidden">
        <div
          className={`${barColorClass} h-2 rounded-full transition-all duration-500 ease-out`}
          style={{ width: `${Math.min(100, Math.max(0, animatedValue))}%` }}
        />
      </div>
    </div>
  )
}

export function DashboardRevenueChart({
  cashflowSeries = [],
  revenueData,
  paymentMethodData = [],
  paymentMethods,
  totalRevenue,
  forecastMetrics,
  period = "month",
  customStartDate = "",
  customEndDate = "",
}: DashboardRevenueChartProps) {
  const [chartMode, setChartMode] = useState<"cashflow" | "revenue">("cashflow")

  const rawMethods = paymentMethods && paymentMethods.length > 0 ? paymentMethods : paymentMethodData
  const activePaymentMethods = React.useMemo(() => {
    return (rawMethods || []).filter((m) => Number(m.amount ?? 0) > 0 || Number(m.percentage ?? 0) > 0)
  }, [rawMethods])

  // Structure stable et canonique pour morphing angulaire continu dans Recharts sans flash DOM
  const stablePieData = React.useMemo(() => {
    if (!activePaymentMethods || activePaymentMethods.length === 0) return []

    return activePaymentMethods
      .map((m, idx) => ({
        name: m.method,
        method: m.method,
        value: Number(m.amount ?? 0),
        amount: Number(m.amount ?? 0),
        percentage: Number(m.percentage ?? 0),
        color: METHOD_COLORS[m.method] || DEFAULT_PIE_COLORS[idx % DEFAULT_PIE_COLORS.length],
      }))
      .sort((a, b) => {
        const idxA = CANONICAL_METHODS.indexOf(a.name as any)
        const idxB = CANONICAL_METHODS.indexOf(b.name as any)
        if (idxA !== -1 && idxB !== -1) return idxA - idxB
        if (idxA !== -1) return -1
        if (idxB !== -1) return 1
        return a.name.localeCompare(b.name)
      })
  }, [activePaymentMethods])

  const chartData = React.useMemo(() => {
    if (chartMode === "cashflow") {
      if (cashflowSeries && cashflowSeries.length > 0) {
        return cashflowSeries.map((c) => ({
          label: c.label || c.date || "",
          date: c.date || c.label || "",
          income: Number(c.income) || 0,
          expense: Number(c.expense) || 0,
          revenue: Number(c.revenue) || 0,
          value: Number(c.revenue ?? c.income) || 0,
        }))
      }
      return revenueData.map((r) => ({
        label: r.label,
        date: r.date || r.label,
        income: Number(r.value) || 0,
        expense: 0,
        revenue: Number(r.revenue ?? r.value) || 0,
        value: Number(r.value) || 0,
      }))
    }
    return revenueData.map((r) => ({
      label: r.label,
      date: r.date || r.label,
      income: 0,
      expense: 0,
      value: Number(r.value ?? r.revenue) || 0,
      revenue: Number(r.revenue ?? r.value) || 0,
    }))
  }, [chartMode, cashflowSeries, revenueData])

  const hasCashflowData = React.useMemo(() => {
    if (chartMode === "cashflow") {
      return chartData.some((d) => Number(d.income) > 0 || Number(d.expense) > 0) || totalRevenue > 0
    }
    return chartData.some((d) => Number(d.value) > 0 || Number(d.revenue) > 0) || totalRevenue > 0
  }, [chartMode, chartData, totalRevenue])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Graphique Principal : Évolution Commerciale & Flux de Trésorerie */}
      <Card className="lg:col-span-2 border-border shadow-sm flex flex-col justify-start">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2">
          <div>
            <CardTitle className="text-md font-semibold text-foreground flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" />
              Évolution de l&apos;activité
            </CardTitle>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1">
              <CardDescription className="text-xs">
                {chartMode === "cashflow"
                  ? "Entrées et sorties de trésorerie (FCFA)"
                  : "Montant des factures émises (FCFA)"}
              </CardDescription>
              {chartMode === "cashflow" ? (
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border border-emerald-500/20">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
                    Encaissements
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                    <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                    Dépenses
                  </span>
                </div>
              ) : (
                <span className="inline-flex items-center gap-1.5 text-[11px] font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20">
                  <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0" />
                  Factures émises
                </span>
              )}
            </div>
          </div>

          <SegmentedControl label="Données du graphique" options={CHART_MODES} value={chartMode} onChange={setChartMode} className="shrink-0" />
        </CardHeader>

        <CardContent className="h-[340px] pt-2 pb-4 overflow-hidden">
          {!hasCashflowData ? (
            <div className="flex flex-col items-center justify-center h-full border border-dashed rounded-lg text-muted-foreground text-center p-6">
              <BarChart2 className="w-8 h-8 text-muted-foreground/40 mb-2" aria-hidden="true" />
              <p className="text-sm">
                {chartMode === "cashflow" ? "Aucune entrée ni sortie sur la période" : "Aucune facture émise sur la période"}
              </p>
            </div>
          ) : (
            <motion.div
              key={`${period}-${chartMode}`}
              initial={{ opacity: 0.35, y: 4, scale: 0.995 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="w-full h-[290px] min-h-[290px] relative"
            >
              <ResponsiveContainer width="100%" height={285} minWidth={0} minHeight={280}>
                <AreaChart data={chartData} margin={{ top: 10, right: 14, left: 0, bottom: 16 }}>
                  <defs>
                    {/* Dégradé Recettes / Encaissements (Émeraude #10b981) */}
                    <linearGradient id="colorIncome" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>

                    {/* Dégradé Dépenses / Sorties (Rose/Rouge #e11d48) */}
                    <linearGradient id="colorExpense" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#e11d48" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0.0} />
                    </linearGradient>

                    {/* Dégradé Revenus Facturés (Bleu #2563eb) */}
                    <linearGradient id="colorRev" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2563eb" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#2563eb" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#88888820" />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fontSize: 10, fontWeight: 700 }}
                    dy={6}
                  />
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
                    animationDuration={150}
                    animationEasing="ease-out"
                    content={({ active, payload, label }: any) => {
                      if (active && payload && payload.length) {
                        if (chartMode === "cashflow") {
                          const inc = payload.find((p: any) => p.dataKey === "income")?.value ?? 0
                          const exp = payload.find((p: any) => p.dataKey === "expense")?.value ?? 0
                          const net = inc - exp
                          return (
                            <div className="bg-popover text-popover-foreground border border-border shadow-lg rounded-lg p-3 text-xs space-y-1.5 min-w-[190px]">
                              <p className="font-semibold text-xs text-muted-foreground">{label}</p>
                              <div className="flex items-center justify-between text-emerald-600 font-semibold gap-3">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                                  Encaissements :
                                </span>
                                <span className="tabular-nums">{formatCurrency(inc)}</span>
                              </div>
                              <div className="flex items-center justify-between text-rose-500 font-semibold gap-3">
                                <span className="flex items-center gap-1.5">
                                  <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
                                  Dépenses :
                                </span>
                                <span className="tabular-nums">{formatCurrency(exp)}</span>
                              </div>
                              <div className="border-t border-border pt-1.5 flex items-center justify-between font-bold">
                                <span className="text-muted-foreground">Solde net :</span>
                                <span className={`tabular-nums font-mono ${net >= 0 ? "text-emerald-600" : "text-rose-500"}`}>
                                  {formatCurrency(net)}
                                </span>
                              </div>
                            </div>
                          )
                        }
                        const rev = payload[0]?.value ?? 0
                        return (
                          <div className="bg-popover text-popover-foreground border border-border shadow-lg rounded-lg p-3 text-xs space-y-1 min-w-[170px]">
                            <p className="font-semibold text-xs text-muted-foreground">{label}</p>
                            <div className="flex items-center justify-between text-blue-600 font-semibold gap-3">
                              <span>Facturé :</span>
                              <span className="tabular-nums">{formatCurrency(rev)}</span>
                            </div>
                          </div>
                        )
                      }
                      return null
                    }}
                  />

                  {chartMode === "cashflow" && (
                    <Area
                      type="monotone"
                      dataKey="income"
                      name="Encaissements"
                      stroke="#10b981"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorIncome)"
                      isAnimationActive={true}
                      animationBegin={0}
                      animationDuration={450}
                      animationEasing="ease-out"
                      activeDot={{ r: 5, strokeWidth: 2, className: "transition-transform duration-150" }}
                    />
                  )}
                  {chartMode === "cashflow" && (
                    <Area
                      type="monotone"
                      dataKey="expense"
                      name="Dépenses"
                      stroke="#e11d48"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorExpense)"
                      isAnimationActive={true}
                      animationBegin={0}
                      animationDuration={450}
                      animationEasing="ease-out"
                      activeDot={{ r: 5, strokeWidth: 2, className: "transition-transform duration-150" }}
                    />
                  )}
                  {chartMode === "revenue" && (
                    <Area
                      type="monotone"
                      dataKey="value"
                      name="Factures émises"
                      stroke="#2563eb"
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#colorRev)"
                      isAnimationActive={true}
                      animationBegin={0}
                      animationDuration={450}
                      animationEasing="ease-out"
                      activeDot={{ r: 5, strokeWidth: 2, className: "transition-transform duration-150" }}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </motion.div>
          )}
        </CardContent>
      </Card>

      {/* Carte Latérale : Modes de Paiement & Prévisions d'Encaissement */}
      <Card className="border-border shadow-sm flex flex-col justify-start">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="text-md font-semibold text-foreground flex items-center gap-2">
              <PieIcon className="w-4 h-4 text-primary opacity-80" />
              Modes de paiement
            </CardTitle>
          </div>
          <CardDescription className="text-xs">
            Répartition des encaissements
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-2 pt-1 pb-4">
          {/* Donut Chart en haut — Morphing angulaire continu, cornerRadius={5}, paddingAngle={3} */}
          <div className="h-[175px] flex items-center justify-center">
            {stablePieData && stablePieData.length > 0 ? (
              <ResponsiveContainer width="100%" height={175} minWidth={0} minHeight={170}>
                <PieChart margin={{ top: 8, right: 8, bottom: 8, left: 8 }}>
                  <Pie
                    data={stablePieData}
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="85%"
                    paddingAngle={3}
                    cornerRadius={5}
                    dataKey="value"
                    nameKey="name"
                    isAnimationActive={true}
                    animationBegin={0}
                    animationDuration={450}
                    animationEasing="ease-out"
                  >
                    {stablePieData.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    cursor={{ stroke: "#94a3b8", strokeWidth: 1, strokeDasharray: "4 4" }}
                    animationDuration={150}
                    animationEasing="ease-out"
                    content={({ active, payload }: any) => {
                      if (active && payload && payload.length) {
                        const item = payload[0]?.payload || payload[0]
                        const amount = Number(item.amount ?? item.value ?? 0)
                        const pct = Number(item.percentage ?? (totalRevenue > 0 ? Math.round((amount / totalRevenue) * 100) : 0))
                        return (
                          <div className="bg-popover text-popover-foreground border border-border shadow-lg rounded-lg px-3 py-2 text-xs space-y-0.5">
                            <p className="font-bold text-foreground flex items-center gap-1.5">
                              <span
                                className="w-2 h-2 rounded-full inline-block shrink-0"
                                style={{ backgroundColor: item.color || item.payload?.fill || payload[0]?.color || "#f59e0b" }}
                              />
                              {item.name || item.method}
                            </p>
                            <p className="font-semibold text-muted-foreground tabular-nums">
                              {formatCurrency(amount)} <span className="text-foreground font-bold">({pct} %)</span>
                            </p>
                          </div>
                        )
                      }
                      return null
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-muted-foreground">Aucun paiement sur la période</p>
            )}
          </div>

          {/* Légende sous le Donut avec pourcentages animés et synchronisés */}
          {stablePieData && stablePieData.length > 0 && (
            <div className="my-2 pt-2 border-t border-border/50 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1">
              {stablePieData.map((entry) => {
                const pct = entry.percentage ?? (entry.amount <= 100 ? entry.amount : 0)
                return (
                  <AnimatedLegendItem
                    key={entry.name}
                    name={entry.name}
                    percentage={pct}
                    color={entry.color}
                  />
                )
              })}
            </div>
          )}

          {/* Bloc Visuel : Prévisions & Ratios Clés avec barres animées */}
          <div className="pt-2 border-t border-border/80 space-y-2 pb-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                Ratios clés
              </span>
            </div>

            {/* Taux de recouvrement */}
            <AnimatedMetricRate
              label="Taux de recouvrement"
              value={forecastMetrics?.collectionRate == null ? null : Math.round(Number(forecastMetrics.collectionRate))}
              emptyHint="Rien n'a été facturé ni encaissé sur la période"
              barColorClass="bg-emerald-500"
              textColorClass="text-emerald-600"
            />

            {/* Taux de conversion Devis */}
            <AnimatedMetricRate
              label="Taux de conversion des devis"
              value={forecastMetrics?.quoteConversionRate == null ? null : Math.round(Number(forecastMetrics.quoteConversionRate))}
              emptyHint="Aucun devis émis sur la période"
              barColorClass="bg-primary"
              textColorClass="text-primary"
            />
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
