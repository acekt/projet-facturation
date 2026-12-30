"use client"

import * as React from "react"
import { format, isValid } from "date-fns"
import { fr } from "date-fns/locale"
import { CalendarIcon } from "lucide-react"

import { cn, parseDateInputToIso } from "@workspace/ui/lib/utils"
import { Button } from "@workspace/ui/components/button"
import { Calendar } from "@workspace/ui/components/calendar"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@workspace/ui/components/popover"

interface DatePickerProps {
  /** Valeur ISO YYYY-MM-DD (stockee en base) */
  value: string
  onChange: (isoDate: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  id?: string
  /** Nom du champ, lu avec la date choisie (« Date du paiement : 24/12/2026 »). */
  label?: string
  /** Date facultative : ajoute « Effacer la date » dans le calendrier. */
  clearable?: boolean
  /** Premier jour choisissable (AAAA-MM-JJ) : les jours précédents sont grisés. */
  min?: string
  /** Dernier jour choisissable (AAAA-MM-JJ) : les jours suivants sont grisés. */
  max?: string
  "aria-invalid"?: React.AriaAttributes["aria-invalid"]
  "aria-describedby"?: string
}

/**
 * DatePicker FR -- Popover + Calendar
 * - Affichage : JJ/MM/AAAA (date-fns locale fr)
 * - Stockage  : YYYY-MM-DD (ISO) pour la base SQLite
 */
export function DatePicker({
  value,
  onChange,
  placeholder = "JJ/MM/AAAA",
  disabled = false,
  className,
  id,
  label,
  clearable = false,
  min,
  max,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedby,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false)

  const selected: Date | undefined = React.useMemo(() => {
    if (!value) return undefined
    const iso = parseDateInputToIso(value)
    if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      const [y, m, d] = iso.split("-").map(Number)
      const dt = new Date(y, m - 1, d)
      return isValid(dt) ? dt : undefined
    }
    return undefined
  }, [value])

  const handleSelect = (day: Date) => {
    onChange(format(day, "yyyy-MM-dd"))
    setOpen(false)
  }

  // Une date très ancienne ou lointaine reste visible dans le calendrier, même hors de la plage proposée.
  const year = new Date().getFullYear()
  const limit = (day?: string) => {
    const [y, m, d] = day ? day.split("-").map(Number) : []
    return y && m && d ? new Date(y, m - 1, d) : undefined
  }
  const firstDay = limit(min)
  const lastDay = limit(max)
  const startMonth = firstDay ?? new Date(Math.min(year - 10, selected?.getFullYear() ?? year), 0)
  const endMonth = lastDay ?? new Date(Math.max(year + 5, selected?.getFullYear() ?? year), 11)

  const displayLabel = selected
    ? format(selected, "dd/MM/yyyy", { locale: fr })
    : null

  return (
    <Popover open={open} onOpenChange={disabled ? undefined : setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          id={id}
          variant="outline"
          disabled={disabled}
          aria-label={label ? `${label} : ${displayLabel ?? "non renseignée"}` : undefined}
          aria-invalid={ariaInvalid}
          aria-describedby={ariaDescribedby}
          className={cn(
            "w-full justify-start border-input bg-card text-left font-normal text-foreground hover:border-slate-400",
            !displayLabel && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon className="mr-0.5 shrink-0 text-muted-foreground" />
          <span className="truncate tabular-nums">{displayLabel ?? placeholder}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          required
          selected={selected}
          onSelect={handleSelect}
          defaultMonth={selected}
          startMonth={startMonth}
          endMonth={endMonth}
          disabled={[...(firstDay ? [{ before: firstDay }] : []), ...(lastDay ? [{ after: lastDay }] : [])]}
          autoFocus
        />
        <div className="flex items-center justify-between gap-2 border-t border-border p-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => handleSelect(new Date())}>
            Aujourd&apos;hui
          </Button>
          {clearable && value && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-muted-foreground"
              onClick={() => {
                onChange("")
                setOpen(false)
              }}
            >
              Effacer la date
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
