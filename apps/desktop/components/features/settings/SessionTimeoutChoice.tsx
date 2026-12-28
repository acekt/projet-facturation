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
      <Label id={labelId} className="text-muted-foreground">Déconnexion après inactivité</Label>
      <div role="group" aria-labelledby={labelId} className="flex flex-wrap gap-2">
        {SESSION_TIMEOUT_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            aria-pressed={value === opt.value}
            onClick={() => onChange(opt.value)}
            disabled={disabled}
            className={cn(
              "px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
              value === opt.value
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground hover:bg-secondary",
              disabled && "opacity-60 cursor-not-allowed"
            )}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
  )
}
