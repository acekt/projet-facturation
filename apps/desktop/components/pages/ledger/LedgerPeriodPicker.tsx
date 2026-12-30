"use client"

import * as React from "react"
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading, PopoverRule } from "@workspace/ui/components/popover-parts"
import { cn, getLocalTodayIso } from "@/lib/utils"
import { capitalize } from "@/lib/utils/french"
import { ALL_TIME, currentMonthPeriod, describePeriod, MONTHS_FR, shiftPeriod, type LedgerPeriod } from "@/lib/utils/ledger"

const SHORT_MONTHS = ["Janv.", "Févr.", "Mars", "Avril", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."]

const chipClass =
  "h-9 cursor-pointer rounded-md px-2 text-sm font-semibold tabular-nums transition-colors focus-visible:outline-3 focus-visible:outline-ring"
const chip = (active: boolean) => cn(chipClass, active ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground hover:bg-border")

/** Mois affiché, avec le précédent et le suivant ; une bulle pour choisir un autre mois, une année, un jour ou toutes les dates. */
export function LedgerPeriodPicker({ period, years, onChange }: { period: LedgerPeriod; years: string[]; onChange: (period: LedgerPeriod) => void }) {
  const [open, setOpen] = React.useState(false)
  const today = getLocalTodayIso()
  const isYear = period.month === "all" && !period.day
  const previous = period.day ? null : shiftPeriod(period, -1)
  const next = period.day ? null : shiftPeriod(period, 1)
  const label = period.year === "all" && !period.day ? "Toutes les dates" : capitalize(describePeriod(period))
  /** Année des mois proposés : celle affichée, sinon l'année en cours. */
  const monthsYear = period.year === "all" ? today.slice(0, 4) : period.year

  const choose = (value: LedgerPeriod) => {
    setOpen(false)
    onChange(value)
  }

  return (
    <div role="group" aria-label="Période affichée" className="flex h-(--commande) shrink-0 items-center rounded-lg bg-neutre-soft p-1 [&>button]:h-full">
      <Button type="button" variant="ghost" size="icon-sm" disabled={!previous} onClick={() => previous && onChange(previous)} title={isYear ? "Année précédente" : "Mois précédent"}>
        <ChevronLeft />
        <span className="sr-only">{isYear ? "Année précédente" : "Mois précédent"}</span>
      </Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="gap-1.5 px-2 has-[>svg]:px-2" aria-label={`Période : ${label}`}>
            <span className="tabular-nums">{label}</span>
            <ChevronDown className="size-4 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-81">
          <PopoverHeading title="Période" hint="Les soldes restent ceux d'aujourd'hui." />
          <div role="group" aria-label="Mois" className="grid grid-cols-4 gap-1.5 pt-2.5">
            {MONTHS_FR.map(({ value, label: name }, index) => (
              <button
                key={value}
                type="button"
                aria-label={`${name} ${monthsYear}`}
                aria-pressed={!period.day && period.year !== "all" && period.month === value}
                onClick={() => choose({ year: monthsYear, month: value, day: "" })}
                className={chip(!period.day && period.year !== "all" && period.month === value)}
              >
                {SHORT_MONTHS[index]}
              </button>
            ))}
          </div>
          <PopoverRule className="mt-3" />
          <p className="pt-1.5 pb-2 text-sm font-semibold text-foreground">Une année entière</p>
          <div className="flex flex-wrap gap-1.5">
            {years.map((year) => (
              <button key={year} type="button" aria-pressed={isYear && period.year === year} onClick={() => choose({ year, month: "all", day: "" })} className={cn(chip(isYear && period.year === year), "px-3")}>
                {year}
              </button>
            ))}
            <button type="button" aria-pressed={isYear && period.year === "all"} onClick={() => choose(ALL_TIME)} className={cn(chip(isYear && period.year === "all"), "px-3")}>
              Toutes
            </button>
          </div>
          <PopoverRule className="mt-3" />
          <p className="pt-1.5 pb-2 text-sm font-semibold text-foreground">Un jour précis</p>
          <DatePicker
            label="Un jour précis"
            clearable
            value={period.day}
            onChange={(day) => (day ? choose({ year: day.slice(0, 4), month: day.slice(5, 7), day }) : onChange({ ...period, day: "" }))}
            placeholder="JJ/MM/AAAA"
          />
          <Button type="button" variant="secondary" className="mt-2 w-full" onClick={() => choose(currentMonthPeriod(today))}>
            <CalendarDays /> Revenir à ce mois-ci
          </Button>
        </PopoverContent>
      </Popover>
      <Button type="button" variant="ghost" size="icon-sm" disabled={!next} onClick={() => next && onChange(next)} title={isYear ? "Année suivante" : "Mois suivant"}>
        <ChevronRight />
        <span className="sr-only">{isYear ? "Année suivante" : "Mois suivant"}</span>
      </Button>
    </div>
  )
}
