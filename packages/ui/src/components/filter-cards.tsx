'use client'

import * as React from 'react'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@workspace/ui/lib/utils'
import { TONE_SOFT, type Tone } from '@workspace/ui/components/icon-tile'

export interface FilterCardOption {
  value: string
  label: string
  /** Ce que le nombre ne dit pas : un montant, une période. */
  hint?: React.ReactNode
  count: number
  icon: LucideIcon
  /** `nuit` : la première carte, qui montre tout. */
  tone?: Tone | 'nuit'
}

interface FilterCardsProps {
  /** Lu par les lecteurs d'écran : « État des factures ». */
  label: string
  options: FilterCardOption[]
  /** Valeur active ; aucune carte n'est allumée si elle n'est pas dans la liste (filtre choisi ailleurs). */
  value: string
  onValueChange: (value: string) => void
  /**
   * Pages ouvertes aussi sur un téléphone ou une tablette (Hub), avec des libellés de plusieurs mots : deux rangées sur une
   * largeur moyenne, l'icône seulement quand elle laisse la place au libellé, qui passe à la ligne au lieu d'être coupé.
   */
  longLabels?: boolean
  className?: string
}

const GRID = {
  short: 'grid-cols-2 @min-[560px]/cartes:grid-cols-[repeat(var(--cartes),minmax(0,1fr))] @min-[860px]/cartes:gap-3 @max-[559px]/cartes:[&>*:last-child:nth-child(odd)]:col-span-2',
  long: 'grid-cols-2 @min-[820px]/cartes:grid-cols-[repeat(var(--cartes),minmax(0,1fr))] @min-[1100px]/cartes:gap-3 @max-[819px]/cartes:[&>*:last-child:nth-child(odd)]:col-span-2',
  /** Cinq cartes : trois puis deux. */
  longFive:
    'grid-cols-2 @min-[820px]/cartes:grid-cols-5 @min-[1100px]/cartes:gap-3 @max-[559px]/cartes:[&>*:last-child]:col-span-2 @min-[560px]/cartes:@max-[819px]/cartes:grid-cols-6 @min-[560px]/cartes:@max-[819px]/cartes:[&>*]:col-span-2 @min-[560px]/cartes:@max-[819px]/cartes:[&>*:nth-child(n+4)]:col-span-3',
}
const ICON = {
  short: '@min-[560px]/cartes:@max-[859px]/cartes:hidden @min-[860px]/cartes:@max-[1019px]/cartes:size-9',
  long: '@max-[479px]/cartes:hidden @min-[820px]/cartes:@max-[1099px]/cartes:hidden',
}
const GAP = {
  short: '@min-[860px]/cartes:@max-[1019px]/cartes:gap-2.5 @min-[1020px]/cartes:pr-4',
  long: '@min-[1100px]/cartes:pr-4',
}

/** Fond de la carte active : assez foncé pour porter un texte blanc (4,5:1 au moins). */
const ACTIVE: Record<Tone | 'nuit', string> = {
  nuit: 'bg-[#21397f] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#21397f]',
  royal: 'bg-[#1450f5] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#1450f5]',
  turquoise: 'bg-[#0a7a6e] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#0a7a6e]',
  ambre: 'bg-[#8a5200] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#8a5200]',
  corail: 'bg-[#d5343a] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#d5343a]',
  violet: 'bg-[#5a3ddb] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#5a3ddb]',
  neutre: 'bg-[#4b5c90] shadow-[inset_0_1px_0_rgba(255,255,255,.25),0_16px_26px_-16px_#4b5c90]',
}

/**
 * Filtres principaux d'une liste, avec leur nombre : ce qui demande une action se voit avant d'ouvrir quoi que ce soit.
 * Une carte se choisit d'un clic ; la choisir à nouveau revient à la première, qui montre tout.
 */
export function FilterCards({ label, options, value, onValueChange, longLabels = false, className }: FilterCardsProps) {
  const first = options[0]?.value
  const size = longLabels ? 'long' : 'short'
  return (
    <div className={cn('@container/cartes shrink-0', className)}>
      <div
        role="group"
        aria-label={label}
        style={{ '--cartes': options.length } as React.CSSProperties}
        className={cn('grid gap-2.5', GRID[longLabels && options.length === 5 ? 'longFive' : size])}
      >
        {options.map(({ value: id, label: title, hint, count, icon: Icon, tone = 'royal' }) => {
          const active = id === value
          return (
            <button
              key={id}
              type="button"
              aria-pressed={active}
              onClick={() => onValueChange(active && first !== undefined ? first : id)}
              className={cn(
                'flex min-h-[70px] min-w-0 cursor-pointer items-center gap-3 rounded-2xl px-3 py-2.5 text-left transition-[background-color,box-shadow,transform] duration-150 active:scale-[.985] focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none motion-reduce:active:scale-100 [@media(max-height:719px)]:min-h-[54px]',
                GAP[size],
                active ? cn('text-white', ACTIVE[tone]) : 'bg-card text-foreground shadow-sm hover:shadow-[var(--shadow-sm),inset_0_0_0_1.5px_var(--border)]',
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'inline-flex size-10 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[19px] [@media(max-height:719px)]:size-9',
                  ICON[size],
                  active ? 'bg-white/18 text-white' : TONE_SOFT[tone === 'nuit' ? 'royal' : tone],
                )}
              >
                <Icon />
              </span>
              <span className="min-w-0 flex-1 leading-tight">
                <span className={cn('text-[15px] font-semibold', longLabels ? 'line-clamp-2' : 'block truncate')}>{title}</span>
                {hint && (
                  <span className={cn('block truncate pt-0.5 text-xs tabular-nums [@media(max-height:719px)]:hidden', active ? 'text-white' : 'text-muted-foreground')}>{hint}</span>
                )}
              </span>
              <span className="shrink-0 text-[23px] leading-none font-bold tracking-[-0.03em] tabular-nums">{count.toLocaleString('fr-FR')}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
