"use client"

import { cn } from "@workspace/ui/lib/utils"

/** Valeurs courantes en un clic, au-dessus ou au-dessous du champ libre : délais, remises, acomptes (ADR-0109). */
export function QuickChoices<T extends number | string>({
  label,
  options,
  value,
  onChange,
  disabled = false,
  className,
}: {
  /** Lu avant le groupe : « Remise en pourcentage ». */
  label: string
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>
  /** `null` : la valeur du champ ne correspond à aucun raccourci. */
  value: T | null
  onChange: (value: T) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn("grid auto-cols-fr grid-flow-col gap-1.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          disabled={disabled || option.disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "h-(--commande) min-w-0 rounded-lg border px-1 text-sm font-semibold whitespace-nowrap transition-colors enabled:cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-50",
            option.value === value ? "border-primary bg-primary-light text-primary" : "border-border enabled:hover:border-input enabled:hover:bg-surface-hover"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
