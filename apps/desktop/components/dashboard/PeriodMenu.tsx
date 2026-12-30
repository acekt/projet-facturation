"use client"

import * as React from "react"
import { CalendarDays, CalendarRange, Check, ChevronDown, History, Infinity as InfinityIcon } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice, PopoverHeading, PopoverRule } from "@workspace/ui/components/popover-parts"
import type { Tone } from "@workspace/ui/components/icon-tile"
import { cn, formatDate, getLocalTodayIso } from "@/lib/utils"
import { daysInBounds, resolveDashboardPeriod, type DashboardRange, type PeriodBounds } from "@/lib/utils/dashboard-period"
import { periodText } from "@/lib/utils/dashboard-view"

/** Au-delà, une plage personnalisée est presque toujours une faute de frappe (année à deux chiffres, 2206…). */
const MAX_CUSTOM_DAYS = 366 * 30

const RANGES: ReadonlyArray<{ id: Exclude<DashboardRange, "custom">; icon: typeof History; tone: Tone }> = [
  { id: "month", icon: CalendarDays, tone: "royal" },
  { id: "quarter", icon: CalendarRange, tone: "turquoise" },
  { id: "year", icon: History, tone: "ambre" },
  { id: "all", icon: InfinityIcon, tone: "violet" },
]

interface PeriodMenuProps {
  range: DashboardRange
  custom: PeriodBounds
  /** Exercices proposés, le plus récent d'abord. */
  years: string[]
  onChoose: (range: DashboardRange, custom?: PeriodBounds) => void
}

/** Un seul réglage de période pour les chiffres et les graphiques : durées courantes, exercice, ou dates au choix. */
export function PeriodMenu({ range, custom, years, onChoose }: PeriodMenuProps) {
  const [open, setOpen] = React.useState(false)
  const [draft, setDraft] = React.useState<PeriodBounds>(custom)
  const [error, setError] = React.useState<string | null>(null)
  const today = getLocalTodayIso()
  const current = periodText(range, custom, today)
  const currentYear = today.slice(0, 4)

  const choose = (next: DashboardRange, bounds?: PeriodBounds) => {
    if (bounds) setDraft(bounds)
    setError(null)
    setOpen(false)
    onChoose(next, bounds)
  }

  const applyDates = () => {
    if (!draft.start || !draft.end) {
      setError("Indiquez une date de début et une date de fin.")
      return
    }
    const bounds = draft.start <= draft.end ? draft : { start: draft.end, end: draft.start }
    if (daysInBounds(bounds) > MAX_CUSTOM_DAYS) {
      setError("Plage trop longue\u00a0: vérifiez l'année saisie.")
      return
    }
    choose("custom", bounds)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Période : ${current.title}`}
          className="glass glass-hover inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          <CalendarDays className="size-[18px]" />
          <span className="tabular-nums">{current.title}</span>
          <ChevronDown className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="max-h-(--radix-popover-content-available-height) w-[352px] overflow-y-auto px-2 pt-4 pb-3">
        <PopoverHeading className="px-2.5 pb-2" title="Période" hint="Elle s'applique à tous les chiffres et graphiques de cette page." />
        {RANGES.map(({ id, icon, tone }) => {
          const { current: bounds } = resolveDashboardPeriod(id, undefined, today)
          return (
            <PopoverChoice
              key={id}
              icon={icon}
              tone={tone}
              title={periodText(id, custom, today).title}
              hint={bounds ? `Du ${formatDate(bounds.start)} au ${formatDate(bounds.end)}` : "Depuis votre premier document"}
              aria-pressed={range === id}
              onClick={() => choose(id)}
              end={range === id ? <Check className="size-[18px] text-primary" /> : undefined}
            />
          )
        })}
        <PopoverRule className="mx-2.5" />
        <div className="px-2.5 pt-1.5">
          <p className="pb-2 text-sm font-semibold text-foreground">Un exercice</p>
          <div className="flex flex-wrap gap-1.5">
            {years.map((year) => {
              const bounds = { start: `${year}-01-01`, end: `${year}-12-31` }
              const active = year === currentYear ? range === "year" : range === "custom" && custom.start === bounds.start && custom.end === bounds.end
              return (
                <button
                  key={year}
                  type="button"
                  aria-pressed={active}
                  onClick={() => (year === currentYear ? choose("year") : choose("custom", bounds))}
                  className={cn(
                    "h-9 cursor-pointer rounded-md px-3 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-3 focus-visible:outline-ring",
                    active ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-border"
                  )}
                >
                  {year}
                </button>
              )
            })}
          </div>
        </div>
        <PopoverRule className="mx-2.5 mt-3" />
        <div className="px-2.5 pt-1.5">
          <p className="pb-2 text-sm font-semibold text-foreground">Des dates précises</p>
          <div className="grid grid-cols-2 gap-2">
            <DatePicker label="Du" value={draft.start} onChange={(start) => setDraft((d) => ({ ...d, start }))} className="px-3 has-[>svg]:px-3" />
            <DatePicker label="Au" value={draft.end} onChange={(end) => setDraft((d) => ({ ...d, end }))} className="px-3 has-[>svg]:px-3" />
          </div>
          {error && (
            <p role="alert" className="pt-2 text-sm font-medium text-destructive">
              {error}
            </p>
          )}
          <Button variant="secondary" className="mt-2 w-full" onClick={applyDates}>
            Afficher ces dates
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
