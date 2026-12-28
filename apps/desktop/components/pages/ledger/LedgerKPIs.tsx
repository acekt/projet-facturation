"use client"

import * as React from "react"
import { TrendingUp, TrendingDown, Wallet, CreditCard } from "lucide-react"
import { StatTile } from "@/components/features/common/StatTile"
import { DEFAULT_PAYMENT_METHODS } from "@/lib/constants/payment-methods"
import { cn, formatCurrency } from "@/lib/utils"
import { compareText } from "@/lib/utils/text"
import type { LedgerSummary } from "@/lib/repositories/LedgerRepository"

interface LedgerKPIsProps {
  summary: LedgerSummary | null
  /** Période affichée, en toutes lettres (« décembre 2026 »). */
  periodLabel: string
}

const METHOD_ORDER: readonly string[] = DEFAULT_PAYMENT_METHODS
const rank = (method: string) => {
  const index = METHOD_ORDER.indexOf(method)
  return index === -1 ? METHOD_ORDER.length : index
}

const count = (value: number, singular: string, plural: string) => `${value.toLocaleString("fr-FR")} ${value > 1 ? plural : singular}`

export function LedgerKPIs({ summary, periodLabel }: LedgerKPIsProps) {
  const methods = React.useMemo(
    () => Object.entries(summary?.byPaymentMethod ?? {}).sort(([a], [b]) => rank(a) - rank(b) || compareText(a, b)),
    [summary]
  )
  const balance = summary?.netBalance ?? 0
  const amount = (value: number | undefined) => (summary ? formatCurrency(value ?? 0) : "—")

  return (
    <div className="grid grid-cols-2 xl:grid-cols-4 gap-2.5 shrink-0">
      <StatTile
        label="Recettes"
        icon={TrendingUp}
        tone="success"
        value={amount(summary?.totalIn)}
        hint={`${count(summary?.countIn ?? 0, "entrée", "entrées")}, ${periodLabel}`}
      />
      <StatTile
        label="Dépenses"
        icon={TrendingDown}
        tone="danger"
        value={amount(summary?.totalOut)}
        hint={`${count(summary?.countOut ?? 0, "sortie", "sorties")}, ${periodLabel}`}
      />
      <StatTile
        label="Solde de la période"
        icon={Wallet}
        tone={balance > 0 ? "success" : balance < 0 ? "danger" : "default"}
        value={amount(balance)}
        hint={balance === 0 ? "Recettes moins dépenses" : `${balance > 0 ? "Excédent" : "Déficit"} : recettes moins dépenses`}
      />
      <StatTile label="Solde par mode de règlement" icon={CreditCard}>
        {methods.length > 0 ? (
          <ul className="max-h-[92px] overflow-y-auto overscroll-contain pr-1 space-y-0.5" tabIndex={0} aria-label="Solde par mode de règlement">
            {methods.map(([method, value]) => (
              <li key={method} className="flex justify-between items-center gap-2 text-xs">
                <span className="text-muted-foreground truncate" title={method}>
                  {method}
                </span>
                <span className={cn("font-semibold tabular-nums whitespace-nowrap", value < 0 ? "text-red-600 dark:text-red-400" : "text-foreground")}>
                  {formatCurrency(value)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">Aucune écriture sur cette période</p>
        )}
      </StatTile>
    </div>
  )
}
