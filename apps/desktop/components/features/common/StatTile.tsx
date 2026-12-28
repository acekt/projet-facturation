"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"

export type StatTone = "default" | "primary" | "success" | "warning" | "danger"

const TONES: Record<StatTone, { value: string; icon: string }> = {
  default: { value: "text-foreground", icon: "text-muted-foreground" },
  primary: { value: "text-primary", icon: "text-primary" },
  success: { value: "text-emerald-600 dark:text-emerald-400", icon: "text-emerald-600 dark:text-emerald-400" },
  warning: { value: "text-amber-600 dark:text-amber-400", icon: "text-amber-600 dark:text-amber-400" },
  danger: { value: "text-red-600 dark:text-red-400", icon: "text-red-600 dark:text-red-400" },
}

interface StatTileProps {
  label: string
  icon: LucideIcon
  value?: React.ReactNode
  /** Précision sous la valeur (période, unité, cumul). */
  hint?: React.ReactNode
  /** Affiché à droite de la valeur (« Excédent »). */
  badge?: React.ReactNode
  tone?: StatTone
  className?: string
  /** Contenu libre à la place de la valeur. */
  children?: React.ReactNode
}

/**
 * Indicateur chiffré commun (ADR-0106) : stock, livre des comptes, notifications, espace opérateur. Chaque page
 * avait sa propre carte, avec des tailles, des graisses et des couleurs différentes.
 */
export function StatTile({ label, icon: Icon, value, hint, badge, tone = "default", className, children }: StatTileProps) {
  const colors = TONES[tone]
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("min-w-0 rounded-xl border border-border bg-card px-3.5 py-2.5 shadow-xs flex flex-col gap-1", className)}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground truncate">{label}</span>
        <Icon className={cn("w-4 h-4 shrink-0", colors.icon)} aria-hidden="true" />
      </div>
      {children ?? (
        <>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cn("text-2xl font-bold tabular-nums whitespace-nowrap", colors.value)}>{value ?? "—"}</span>
            {badge}
          </div>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </>
      )}
    </div>
  )
}
