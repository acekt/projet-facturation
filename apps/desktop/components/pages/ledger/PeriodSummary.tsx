"use client"

import * as React from "react"
import type { Tone } from "@workspace/ui/components/icon-tile"
import { CardEmpty } from "@/components/features/common/SectionCard"
import { cn, formatNumberOnly } from "@/lib/utils"
import { capitalize, plural } from "@/lib/utils/french"
import { expensesByCategory } from "@/lib/utils/ledger"
import { normalizeText } from "@/lib/utils/text"
import type { LedgerEntry, LedgerSummary } from "@/lib/repositories/LedgerRepository"

/** La couleur suit la nature de la dépense, pas son rang : un mois après l'autre, les salaires gardent la leur. */
const CATEGORY_TONES: ReadonlyArray<readonly [RegExp, Tone]> = [
  [/salaire|remuneration|personnel|indemnite/, "violet"],
  [/transport|carburant|deplacement|mission/, "ambre"],
  [/approvisionnement|stock|fourniture|materiel|achat/, "royal"],
  [/impot|taxe|penalite|amende/, "corail"],
  [/loyer|charge|electricite|eau|internet|telecom|maintenance|reparation/, "turquoise"],
]
const toneOf = (category: string | null): Tone => CATEGORY_TONES.find(([words]) => words.test(normalizeText(category)))?.[1] ?? "neutre"
const barColor = (tone: Tone) => (tone === "neutre" ? "var(--muted-foreground)" : `var(--${tone})`)

/** Dépenses de la période par catégorie. Chaque ligne filtre la liste voisine. */
export function ExpenseBreakdown({
  entries,
  periodLabel,
  category,
  onChooseCategory,
}: {
  entries: LedgerEntry[]
  periodLabel: string
  /** Catégorie déjà choisie dans les filtres. */
  category: string | null
  onChooseCategory: (category: string | null) => void
}) {
  const titleId = React.useId()
  const { total, parts } = React.useMemo(() => expensesByCategory(entries, 4), [entries])
  const largest = Math.max(...parts.map((part) => part.amount), 1)
  return (
    <section aria-labelledby={titleId} className="panel px-[22px] pt-[18px] pb-4">
      <h2 id={titleId} className="title-card">Où part l&apos;argent</h2>
      <p className="pt-0.5 pb-2 text-sm text-muted-foreground tabular-nums">
        {capitalize(periodLabel)}
        {total > 0 && `, ${formatNumberOnly(total)} FCFA`}
      </p>
      {parts.length === 0 ? (
        <CardEmpty>Aucune dépense sur cette période.</CardEmpty>
      ) : (
        <ul className="-mx-2">
          {parts.map((part) => {
            const tone = toneOf(part.category)
            const name = part.category === null ? `${part.merged} autres catégories` : part.category || "Sans catégorie"
            const content = (
              <>
                <span className="flex w-full items-baseline justify-between gap-3 text-[14.5px]">
                  <span className="min-w-0 truncate" title={name}>{name}</span>
                  <strong className="shrink-0 font-bold tabular-nums">{formatNumberOnly(part.amount)}</strong>
                </span>
                <span aria-hidden="true" className="mt-1.5 block h-2 w-full rounded-full bg-secondary">
                  <span className="block h-2 rounded-full" style={{ width: `${Math.max(2, Math.round((part.amount / largest) * 100))}%`, background: barColor(tone) }} />
                </span>
              </>
            )
            return (
              <li key={part.category ?? "autres"}>
                {part.category === null ? (
                  <div className="px-2 py-[7px] [@media(max-height:859px)]:py-1">{content}</div>
                ) : (
                  <button
                    type="button"
                    aria-pressed={category === part.category}
                    title={category === part.category ? "Montrer toutes les catégories" : "Montrer ces dépenses"}
                    onClick={() => onChooseCategory(category === part.category ? null : part.category)}
                    className="block w-full cursor-pointer rounded-lg px-2 py-[7px] [@media(max-height:859px)]:py-1 text-left transition-colors hover:bg-surface-hover focus-visible:outline-3 focus-visible:-outline-offset-1 focus-visible:outline-ring aria-pressed:bg-primary-light aria-pressed:text-primary"
                  >
                    {content}
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/** Entrées, sorties et solde de la période. */
export function PeriodBalance({ summary, periodLabel }: { summary: LedgerSummary; periodLabel: string }) {
  const titleId = React.useId()
  const rows = [
    { label: "Entrées", count: summary.countIn, value: summary.totalIn, sign: "+", tone: "text-turquoise-ink" },
    { label: "Sorties", count: summary.countOut, value: summary.totalOut, sign: "−", tone: "" },
  ]
  return (
    <section aria-labelledby={titleId} className="panel px-[22px] pt-[18px] pb-4">
      <h2 id={titleId} className="title-card pb-1.5">Solde, {periodLabel}</h2>
      <dl className="text-[14.5px] tabular-nums">
        {rows.map(({ label, count, value, sign, tone }) => (
          <div key={label} className="flex items-baseline justify-between gap-3 py-1.5">
            <dt className="text-muted-foreground">
              {label}, {formatNumberOnly(count)} écriture{plural(count)}
            </dt>
            <dd className={cn("font-semibold whitespace-nowrap", value > 0 && tone)}>{value > 0 ? sign : ""}{formatNumberOnly(value)}</dd>
          </div>
        ))}
        <div className="mt-1.5 flex items-baseline justify-between gap-3 border-t border-border pt-2.5">
          <dt className="font-semibold">{summary.netBalance < 0 ? "Il est sorti plus qu'entré" : "Reste"}</dt>
          <dd className={cn("text-xl font-bold tracking-[-.02em] whitespace-nowrap", summary.netBalance < 0 && "text-corail-ink")}>
            {summary.netBalance < 0 ? "−" : ""}{formatNumberOnly(Math.abs(summary.netBalance))}
          </dd>
        </div>
      </dl>
    </section>
  )
}
