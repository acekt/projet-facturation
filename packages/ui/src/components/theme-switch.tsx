'use client'

import * as React from 'react'
import { Moon, Sun } from 'lucide-react'

import { cn } from '@workspace/ui/lib/utils'

const noSubscription = () => () => {}

/** Clair ou sombre, avant la connexion. Ensuite, le choix se fait dans le menu du compte, avec « Auto » en plus. */
export function ThemeSwitch({
  theme,
  onChange,
  className,
}: {
  /** Thème affiché ; inconnu du serveur, donc ignoré au premier rendu. */
  theme: string | undefined
  onChange: (theme: 'light' | 'dark') => void
  className?: string
}) {
  const isMounted = React.useSyncExternalStore(noSubscription, () => true, () => false)
  const isDark = isMounted && theme === 'dark'
  const Knob = isDark ? Moon : Sun
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isDark}
      aria-label="Thème sombre"
      title={isDark ? 'Passer au thème clair' : 'Passer au thème sombre'}
      onClick={() => onChange(isDark ? 'light' : 'dark')}
      className={cn(
        'relative flex h-10 w-[76px] shrink-0 cursor-pointer items-center justify-around rounded-full bg-surface-sunken text-muted-foreground shadow-[inset_0_0_0_1px_var(--border)] focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring',
        className,
      )}
    >
      <Sun aria-hidden="true" className="size-[17px]" />
      <Moon aria-hidden="true" className="size-[17px]" />
      <span
        aria-hidden="true"
        className={cn(
          'absolute top-1 left-1 flex size-8 items-center justify-center rounded-full shadow-[0_1px_2px_rgba(9,24,66,.2),0_6px_12px_-6px_rgba(9,24,66,.5)] transition-transform duration-200 motion-reduce:transition-none',
          isDark ? 'translate-x-9 bg-royal text-white' : 'bg-card text-primary',
        )}
      >
        <Knob className="size-[17px]" />
      </span>
    </button>
  )
}
