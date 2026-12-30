"use client"

import { Minus, Plus } from "lucide-react"
import { NumberField } from "@/components/features/common/NumberField"
import { cn } from "@/lib/utils"

const stepClassName =
  "flex h-full w-8.5 shrink-0 items-center justify-center rounded-md text-primary transition-colors enabled:cursor-pointer enabled:hover:bg-primary-light focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:text-muted-foreground disabled:opacity-50"

/** Quantité d'une ligne de document : au clavier, ou d'un clic sur moins et plus (ADR-0109). */
export function QuantityField({
  line,
  value,
  onChange,
  decimals = false,
  disabled = false,
  className,
  ...aria
}: {
  /** Numéro de la ligne, à partir de 1 : il nomme le champ et ses deux boutons. */
  line: number
  value: number
  onChange: (value: number) => void
  decimals?: boolean
  disabled?: boolean
  className?: string
  "aria-invalid"?: true
  "aria-describedby"?: string
}) {
  return (
    <div
      className={cn(
        "flex h-(--commande) items-center rounded-xl border border-border bg-surface-sunken transition-[border-color,box-shadow] has-[input:focus-visible]:border-ring has-[input:focus-visible]:ring-4 has-[input:focus-visible]:ring-ring/16 has-[input[aria-invalid=true]]:border-destructive",
        className
      )}
    >
      <button type="button" aria-label={`Un de moins, ligne ${line}`} disabled={disabled || value <= 1} onClick={() => onChange(Math.max(1, value - 1))} className={stepClassName}>
        <Minus aria-hidden="true" className="size-4" />
      </button>
      <NumberField
        data-quantity=""
        aria-label={`Quantité, ligne ${line}`}
        value={value}
        decimals={decimals}
        onValueChange={onChange}
        disabled={disabled}
        className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 text-center font-bold tabular-nums focus-visible:ring-0 aria-invalid:ring-0"
        {...aria}
      />
      <button type="button" aria-label={`Un de plus, ligne ${line}`} disabled={disabled} onClick={() => onChange(value + 1)} className={stepClassName}>
        <Plus aria-hidden="true" className="size-4" />
      </button>
    </div>
  )
}
