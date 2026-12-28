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
      className={cn("flex flex-wrap items-center gap-1 bg-secondary/60 p-1 rounded-lg border border-border", className)}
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
              "relative text-xs h-7 px-3 rounded-md transition-colors cursor-pointer select-none outline-none focus-visible:ring-2 focus-visible:ring-ring",
              isActive ? "text-primary-foreground font-semibold" : "text-muted-foreground hover:text-foreground font-medium"
            )}
          >
            {isActive && (
              <motion.span
                layoutId={indicatorId}
                className="absolute inset-0 bg-primary rounded-md shadow-sm"
                transition={{ type: "spring", stiffness: 450, damping: 35 }}
              />
            )}
            <span className="relative z-10 flex items-center gap-1.5">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
