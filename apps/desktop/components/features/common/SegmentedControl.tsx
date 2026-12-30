"use client"

import * as React from "react"
import { motion } from "framer-motion"
import { cn } from "@/lib/utils"

export interface SegmentedOption<T extends string> {
  value: T
  label: React.ReactNode
}

interface SegmentedControlProps<T extends string> {
  /** Décrit le choix aux lecteurs d'écran (« Période », « Type de graphique »…). */
  label: string
  options: ReadonlyArray<SegmentedOption<T>>
  value: T
  onChange: (value: T) => void
  className?: string
}

/** Choix exclusif entre quelques vues, avec indicateur glissant. Une seule implémentation pour toute l'application. */
export function SegmentedControl<T extends string>({ label, options, value, onChange, className }: SegmentedControlProps<T>) {
  const indicatorId = React.useId()
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-wrap items-center gap-1 rounded-lg bg-neutre-soft p-1", className)}
    >
      {options.map((opt) => {
        const isActive = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(opt.value)}
            className={cn(
              "relative h-[calc(var(--commande)_-_--spacing(2))] cursor-pointer rounded-sm px-3 text-sm font-semibold whitespace-nowrap transition-colors select-none focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring",
              isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground"
            )}
          >
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                className="absolute inset-0 rounded-sm bg-segment shadow-[0_1px_2px_rgba(9,24,66,.14)]"
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
              />
            )}
            <span className="relative z-10 flex items-center justify-center gap-1.5">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
