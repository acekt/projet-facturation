"use client"

import * as React from "react"
import { Label } from "@workspace/ui/components/label"
import { SESSION_TIMEOUT_OPTIONS } from "@/lib/constants/company"
import { cn } from "@/lib/utils"

/** Durées proposées avant la déconnexion automatique : mêmes choix à l'installation et dans les paramètres. */
export function SessionTimeoutChoice({
  value,
  onChange,
  disabled = false,
}: {
  value: number
  onChange: (minutes: number) => void
  disabled?: boolean
}) {
  const labelId = React.useId()
  return (
    <div className="space-y-2">
      <Label id={labelId}>Déconnexion après une absence</Label>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-1.5">
        {SESSION_TIMEOUT_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            disabled={disabled}
            className={cn(
              "h-(--commande) rounded-lg border px-3 text-sm font-semibold whitespace-nowrap transition-colors enabled:cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:opacity-60",
              value === option.value ? "border-primary bg-primary-light text-primary" : "border-border enabled:hover:border-input enabled:hover:bg-surface-hover"
            )}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}
