'use client'

import * as React from 'react'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@workspace/ui/lib/utils'
import { IconBubble, TONE_FILL, type Tone } from '@workspace/ui/components/icon-tile'

/** Titre d'une bulle : ce qu'elle explique, puis une phrase si elle apporte quelque chose. */
export function PopoverHeading({ title, hint, className }: { title: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('pb-1.5', className)}>
      <p className="text-base font-bold tracking-[-0.01em] text-foreground">{title}</p>
      {hint && <p className="pt-0.5 text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

/** Une ligne « libellé, valeur ». `dot` rappelle la couleur du graphique qui se trouve derrière la bulle. */
export function PopoverRow({
  label,
  value,
  dot,
  strong = false,
  className,
}: {
  label: React.ReactNode
  value: React.ReactNode
  dot?: Tone
  strong?: boolean
  className?: string
}) {
  return (
    <div className={cn('flex items-baseline justify-between gap-4 py-[7px] text-sm', className)}>
      <span className={cn('flex min-w-0 items-baseline gap-2', strong ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
        {dot && <span aria-hidden="true" className={cn('size-2.5 shrink-0 translate-y-px rounded-[3px]', TONE_FILL[dot])} />}
        <span className="min-w-0 break-words">{label}</span>
      </span>
      <span className="shrink-0 text-right font-semibold whitespace-nowrap text-foreground tabular-nums">{value}</span>
    </div>
  )
}

export function PopoverRule({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn('my-1.5 h-px bg-border', className)} />
}

/** Contenu d'un choix : pastille, intitulé, précision. À poser dans un bouton, un lien ou une entrée de menu. */
export function ChoiceContent({
  icon,
  tone = 'royal',
  title,
  hint,
  end,
}: {
  icon: LucideIcon | React.ComponentType<{ className?: string }>
  tone?: Tone
  title: React.ReactNode
  hint?: React.ReactNode
  end?: React.ReactNode
}) {
  return (
    <>
      <IconBubble icon={icon} tone={tone} className="size-[34px] [&_svg]:size-4" />
      <span className="min-w-0 flex-1 text-left">
        <span className="block font-semibold text-foreground">{title}</span>
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      {end}
    </>
  )
}

export const choiceClassName =
  'flex min-h-[46px] w-full cursor-pointer items-center gap-3 rounded-[11px] px-2.5 py-1.5 text-left text-sm font-medium text-foreground transition-colors hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-3 focus-visible:-outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50'

export function PopoverChoice({
  icon,
  tone,
  title,
  hint,
  end,
  className,
  ...props
}: Omit<React.ComponentProps<'button'>, 'title'> & React.ComponentProps<typeof ChoiceContent>) {
  return (
    <button type="button" className={cn(choiceClassName, className)} {...props}>
      <ChoiceContent icon={icon} tone={tone} title={title} hint={hint} end={end} />
    </button>
  )
}
