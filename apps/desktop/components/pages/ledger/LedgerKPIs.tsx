"use client"

import * as React from "react"
import { TrendingUp, TrendingDown, Wallet, CreditCard } from "lucide-react"
import { Card } from "@workspace/ui/components/card"
import { Badge } from "@workspace/ui/components/badge"
import type { LedgerSummary } from "@/lib/repositories/LedgerRepository"

interface LedgerKPIsProps {
  summary: LedgerSummary | null
  formatAmount: (val: number) => string
}

const CANONICAL_METHODS_ORDER = [
  "Virement Bancaire",
  "Airtel Money",
  "Moov Money",
  "Chèque",
  "Espèces",
]

export function LedgerKPIs({ summary, formatAmount }: LedgerKPIsProps) {
  const sortedPaymentMethods = React.useMemo(() => {
    if (!summary?.byPaymentMethod) return []
    const entries = Object.entries(summary.byPaymentMethod)
    return entries.sort(([a], [b]) => {
      const idxA = CANONICAL_METHODS_ORDER.indexOf(a)
      const idxB = CANONICAL_METHODS_ORDER.indexOf(b)
      if (idxA !== -1 && idxB !== -1) return idxA - idxB
      if (idxA !== -1) return -1
      if (idxB !== -1) return 1
      return a.localeCompare(b, "fr")
    })
  }, [summary])

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2.5 shrink-0">
      <Card className="bg-card border border-border rounded-xl shadow-sm p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
        <div className="flex flex-row items-center justify-between pb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Total Recettes (Entrées)
          </span>
          <TrendingUp className="w-4 h-4 text-emerald-600 shrink-0" />
        </div>
        <div>
          <div className="text-2xl font-bold text-emerald-600 font-sans tabular-nums whitespace-nowrap tracking-normal">
            {formatAmount(summary?.totalIn || 0)}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {summary?.countIn || 0} entrée{(summary?.countIn || 0) > 1 ? "s" : ""} sur la période
          </p>
        </div>
      </Card>

      <Card className="bg-card border border-border rounded-xl shadow-sm p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
        <div className="flex flex-row items-center justify-between pb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Total Dépenses (Sorties)
          </span>
          <TrendingDown className="w-4 h-4 text-rose-600 shrink-0" />
        </div>
        <div>
          <div className="text-2xl font-bold text-rose-600 font-sans tabular-nums whitespace-nowrap tracking-normal">
            {formatAmount(summary?.totalOut || 0)}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {summary?.countOut || 0} sortie{(summary?.countOut || 0) > 1 ? "s" : ""} sur la période
          </p>
        </div>
      </Card>

      <Card className="bg-card border border-border rounded-xl shadow-sm p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
        <div className="flex flex-row items-center justify-between pb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Solde Net de Trésorerie
          </span>
          <Wallet className="w-4 h-4 text-primary shrink-0" />
        </div>
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div
              className={`text-2xl font-bold font-sans tabular-nums whitespace-nowrap tracking-normal ${
                (summary?.netBalance ?? 0) >= 0 ? "text-emerald-600" : "text-rose-600"
              }`}
            >
              {formatAmount(summary?.netBalance || 0)}
            </div>
            {(summary?.netBalance ?? 0) >= 0 ? (
              <Badge variant="outline" className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[10px]">
                Excédent
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-rose-100 text-rose-800 border-rose-200 text-[10px]">
                Déficit
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">Entrées − Sorties</p>
        </div>
      </Card>

      <Card className="bg-card border border-border rounded-xl shadow-sm p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
        <div className="flex flex-row items-center justify-between pb-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Modes de Paiement (Net)
          </span>
          <CreditCard className="w-4 h-4 text-muted-foreground shrink-0" />
        </div>
        <div className="max-h-[90px] overflow-y-auto overscroll-contain pr-1 space-y-1">
          {sortedPaymentMethods.length > 0 ? (
            sortedPaymentMethods.map(([method, amount]) => (
              <div key={method} className="flex justify-between items-center gap-2 text-[11px] leading-snug">
                <span className="text-muted-foreground font-medium truncate" title={method}>
                  {method === "Virement Bancaire" ? "Virement" : method}
                </span>
                <span
                  className={`font-bold font-mono tabular-nums whitespace-nowrap shrink-0 ${
                    amount >= 0 ? "text-foreground" : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {amount > 0 ? `+${formatAmount(amount)}` : formatAmount(amount)}
                </span>
              </div>
            ))
          ) : (
            <span className="text-xs text-muted-foreground italic">Aucune donnée sur la période</span>
          )}
        </div>
      </Card>
    </div>
  )
}
