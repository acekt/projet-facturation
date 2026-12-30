'use client'

import * as React from 'react'
import { ChevronDown, type LucideIcon } from 'lucide-react'

import { curvePath } from '@workspace/ui/lib/curve'
import { cn } from '@workspace/ui/lib/utils'
import { IconTile, TONE_FILL, type Tone } from '@workspace/ui/components/icon-tile'
import { Popover, PopoverContent, PopoverTrigger } from '@workspace/ui/components/popover'

/**
 * Les chiffres clés sur une seule plaque blanche, posée à cheval sur la photo. Chaque chiffre s'ouvre sur son détail.
 * Le nombre de colonnes suit la largeur réelle de la page (menu replié ou non), pas celle de la fenêtre. Sur un téléphone,
 * deux par rangée et l'essentiel seulement : la suite de la page se voit sans défiler, le reste se lit dans la bulle.
 */
export function KpiSlab({
  children,
  flat = false,
  className,
  ...props
}: React.ComponentProps<'section'> & {
  /** Sur une page sans photo : la plaque garde l'ombre légère des autres cartes. */
  flat?: boolean
}) {
  return (
    <section
      className={cn(
        '@container/slab relative rounded-3xl',
        flat
          ? 'shadow-sm'
          : 'shadow-[0_1px_2px_rgba(9,24,66,.06),0_30px_54px_-28px_rgba(9,24,66,.5)] dark:shadow-[0_1px_2px_rgba(0,0,0,.3),0_30px_54px_-28px_rgba(0,0,0,.85)]',
        className,
      )}
      {...props}
    >
      <div className="grid grid-cols-1 gap-px overflow-hidden rounded-3xl bg-border @min-[330px]/slab:grid-cols-2 @min-[900px]/slab:grid-cols-4">
        {children}
      </div>
    </section>
  )
}

/** Courbe miniature, terminée par un point : la tendance, sans échelle ni lecture précise. */
export function Sparkline({ values, tone = 'royal', className }: { values: number[]; tone?: Tone; className?: string }) {
  const id = React.useId()
  if (values.length < 2) return <span aria-hidden="true" className={cn('block h-[34px]', className)} />
  const { line, lastY } = curvePath(values, 300, 4, 30)
  const color = tone === 'neutre' ? 'var(--muted-foreground)' : `var(--${tone})`
  return (
    <span aria-hidden="true" className={cn('relative block h-[34px]', className)}>
      <svg viewBox="0 0 300 34" preserveAspectRatio="none" className="block h-full w-[calc(100%-5px)] overflow-visible">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={color} stopOpacity=".2" />
            <stop offset="1" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${line}L300 34L0 34Z`} fill={`url(#${id})`} />
        <path d={line} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <span
        className="absolute right-0 size-2.5 rounded-full shadow-[0_0_0_2px_var(--card)]"
        style={{ top: lastY - 5, background: color }}
      />
    </span>
  )
}

/** Barre partagée : la part de chaque montant. Une part nulle n'est pas dessinée. */
export function SplitBar({ parts, className }: { parts: ReadonlyArray<{ value: number; tone: Tone }>; className?: string }) {
  const shown = parts.filter((part) => part.value > 0)
  return (
    <span aria-hidden="true" className={cn('my-[13px] flex h-2 gap-0.5', className)}>
      {shown.length === 0 ? (
        <span className="flex-1 rounded-full bg-border" />
      ) : (
        shown.map((part, index) => (
          <span key={index} className={cn('min-w-1.5 rounded-full', TONE_FILL[part.tone])} style={{ flex: `${part.value} 1 0` }} />
        ))
      )}
    </span>
  )
}

interface KpiCellProps {
  icon: LucideIcon
  tone: Tone
  label: string
  value: React.ReactNode
  unit?: string
  /** Courbe ou barre partagée. */
  visual?: React.ReactNode
  /** La phrase qui donne son sens au chiffre. */
  note?: React.ReactNode
  /** Contenu de la bulle. Absent : la cellule n'est pas un bouton. */
  detail?: React.ReactNode
  detailLabel?: string
  align?: 'start' | 'end'
  /** Sans courbe : l'icône se place à gauche du chiffre, la cellule est moins haute (fiches). */
  compact?: boolean
}

export function KpiCell({ icon, tone, label, value, unit, visual, note, detail, detailLabel, align = 'start', compact = false }: KpiCellProps) {
  // Un chiffre court (« 31 ») peut être plus grand qu'un montant dans la même case d'un téléphone.
  const short = (typeof value === 'string' || typeof value === 'number') && String(value).length <= 7
  const body = compact ? (
    <span className="flex items-start gap-3.5 @max-[539px]/slab:flex-col @max-[539px]/slab:gap-2.5">
      <IconTile icon={icon} tone={tone} className="size-[42px] rounded-[13px] [&_svg]:size-5" />
      <span className="w-full min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-sm leading-[1.35] font-semibold text-muted-foreground">
          <span className="min-w-0 flex-1 truncate @max-[539px]/slab:line-clamp-2 @max-[539px]/slab:whitespace-normal" title={label}>{label}</span>
          {detail && (
            <ChevronDown className="size-[17px] shrink-0 transition-transform duration-150 group-data-[state=open]:rotate-180" />
          )}
        </span>
        <span className="block text-[clamp(1.25rem,9.4cqi,1.5625rem)] leading-[1.3] font-bold tracking-[-0.03em] whitespace-nowrap text-foreground proportional-nums">
          {value}
          {unit && <span className="ml-[.28em] text-[14.5px] font-medium tracking-normal text-muted-foreground">{unit}</span>}
        </span>
        {note && <span className="block text-sm text-muted-foreground">{note}</span>}
      </span>
    </span>
  ) : (
    <span className="grid w-full grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-[11px]">
      <IconTile icon={icon} tone={tone} />
      <span
        className={cn(
          'line-clamp-2 min-w-0 text-sm leading-[1.2] font-semibold text-balance text-muted-foreground @max-[539px]/slab:order-2 @max-[539px]/slab:col-span-3',
          !detail && 'col-span-2',
        )}
        title={label}
      >
        {label}
      </span>
      {detail && (
        <ChevronDown className="col-start-3 size-[17px] shrink-0 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180" />
      )}
      <span
        className={cn(
          'col-span-3 flex flex-wrap items-baseline gap-x-1 pt-[13px] pb-[7px] text-[clamp(1.3125rem,11.2cqi,1.6875rem)] leading-[1.15] font-bold tracking-[-0.03em] text-foreground proportional-nums @max-[539px]/slab:order-1 @max-[539px]/slab:pt-2.5 @max-[539px]/slab:pb-0.5',
          short ? '@max-[539px]/slab:text-[1.5rem]' : '@max-[539px]/slab:text-[clamp(1.125rem,10.5cqi,1.3125rem)]',
        )}
      >
        <span className="whitespace-nowrap">{value}</span>
        {unit && <span className="text-[14.5px] font-medium tracking-normal whitespace-nowrap text-muted-foreground @max-[539px]/slab:text-[13px]">{unit}</span>}
      </span>
      {visual && <span className="col-span-3 block min-w-0 @max-[539px]/slab:hidden">{visual}</span>}
      {note && <span className={cn('order-3 col-span-3 block pt-[7px] text-sm text-muted-foreground', detail && '@max-[539px]/slab:hidden')}>{note}</span>}
    </span>
  )
  // Un bouton centre son contenu : en colonne, les cellules restent alignées quand une note passe sur deux lignes.
  const surface =
    '@container flex h-full w-full min-w-0 flex-col justify-start bg-card px-5 pt-[18px] pb-[17px] text-left @max-[539px]/slab:px-4 @max-[539px]/slab:pt-4 @max-[539px]/slab:pb-3.5'
  if (!detail) return <div className={surface}>{body}</div>
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            surface,
            'group cursor-pointer transition-colors hover:bg-surface-hover data-[state=open]:bg-surface-hover focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring',
          )}
        >
          {body}
        </button>
      </PopoverTrigger>
      <PopoverContent align={align} sideOffset={8} className="w-[344px]" aria-label={detailLabel ?? `Détail : ${label}`}>
        {detail}
      </PopoverContent>
    </Popover>
  )
}
