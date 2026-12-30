"use client"

import * as React from "react"
import { Label } from "@workspace/ui/components/label"
import { Switch } from "@workspace/ui/components/switch"
import { cn } from "@/lib/utils"

/** Réglage oui ou non : son nom, ce qu'il change, l'interrupteur à droite. */
export function SwitchRow({
  id,
  label,
  hint,
  className,
  ...control
}: {
  id: string
  label: React.ReactNode
  hint?: React.ReactNode
  className?: string
} & Pick<React.ComponentProps<typeof Switch>, "checked" | "onCheckedChange" | "disabled">) {
  return (
    <div className={cn("flex items-center justify-between gap-5", className)}>
      <div className="min-w-0">
        <Label htmlFor={id} className="leading-snug">{label}</Label>
        {hint && <p id={`${id}-hint`} className="pt-0.5 text-sm text-pretty text-muted-foreground">{hint}</p>}
      </div>
      <Switch id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...control} />
    </div>
  )
}
