'use client'

import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'

/** Choix exclusif entre quelques vues ou réglages. Le poste a sa propre version, dont le repère glisse. */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  /** Décrit le choix aux lecteurs d'écran : « Thème », « Période ». */
  label: string
  options: ReadonlyArray<{ value: T; label: React.ReactNode }>
  value: T | undefined
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cn('flex items-center gap-1 rounded-lg bg-neutre-soft p-1', className)}>
      {options.map((option) => {
        const isActive = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={isActive}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex h-[calc(var(--commande)_-_--spacing(2))] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-sm px-2.5 text-sm font-semibold whitespace-nowrap transition-colors select-none focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring',
              isActive ? 'bg-segment text-foreground shadow-[0_1px_2px_rgba(9,24,66,.14)]' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
