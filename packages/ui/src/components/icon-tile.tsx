import * as React from 'react'
import type { LucideIcon } from 'lucide-react'

import { cn } from '@workspace/ui/lib/utils'

/** Sens des couleurs (ADR-0109) : voir l'en-tête de `theme.css`. */
export type Tone = 'royal' | 'turquoise' | 'ambre' | 'corail' | 'violet' | 'neutre'

/** Fond doux et texte lisible, dans les deux thèmes. */
export const TONE_SOFT: Record<Tone, string> = {
  royal: 'bg-royal-soft text-royal-ink',
  turquoise: 'bg-turquoise-soft text-turquoise-ink',
  ambre: 'bg-ambre-soft text-ambre-ink',
  corail: 'bg-corail-soft text-corail-ink',
  violet: 'bg-violet-soft text-violet-ink',
  neutre: 'bg-neutre-soft text-neutre-ink',
}

/** Couleur pleine, pour les barres et les points. */
export const TONE_FILL: Record<Tone, string> = {
  royal: 'bg-royal',
  turquoise: 'bg-turquoise',
  ambre: 'bg-ambre',
  corail: 'bg-corail',
  violet: 'bg-violet',
  neutre: 'bg-slate-400',
}

const TONE_TILE: Record<Tone, string> = {
  royal: 'from-[#3a70ff] to-[#1450f5] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#1450f5]',
  turquoise: 'from-[#22c0ae] to-[#0c9384] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#0c9384]',
  ambre: 'from-[#ffb733] to-[#ee8f00] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#ee8f00]',
  corail: 'from-[#f4696e] to-[#db3a40] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#db3a40]',
  violet: 'from-[#8a70ff] to-[#6344ea] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#6344ea]',
  neutre: 'from-[#8c9abf] to-[#66749c] shadow-[inset_0_1px_0_rgba(255,255,255,.38),0_8px_16px_-9px_#66749c]',
}

interface IconProps {
  icon?: LucideIcon | React.ComponentType<{ className?: string }>
  /** À la place de `icon`, un élément déjà prêt. */
  children?: React.ReactNode
  tone?: Tone
  className?: string
}

/** Tuile pleine en dégradé : une par chiffre clé, jamais dans une liste. */
export function IconTile({ icon: Icon, children, tone = 'royal', className }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-[38px] shrink-0 items-center justify-center rounded-xl bg-linear-to-b text-white [&_svg]:size-[19px]',
        TONE_TILE[tone],
        className,
      )}
    >
      {Icon ? <Icon /> : children}
    </span>
  )
}

/** Pastille douce : listes, bulles, journal. */
export function IconBubble({ icon: Icon, children, tone = 'royal', className }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-9 shrink-0 items-center justify-center rounded-full [&_svg]:size-[17px]',
        TONE_SOFT[tone],
        className,
      )}
    >
      {Icon ? <Icon /> : children}
    </span>
  )
}

const AVATAR_TONES = [
  'bg-[#dce7ff] text-[#103fc6]',
  'bg-[#d8f4ef] text-[#0a6b60]',
  'bg-[#eae5ff] text-[#4c33c4]',
  'bg-[#ffedc7] text-[#7e4b00]',
  'bg-[#ffe1e2] text-[#af2128]',
  'bg-[#ddebf7] text-[#1d4f7a]',
]

const SMALL_WORDS = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'l', 'd', 'à', 'au', 'aux'])

/** « Garage du Port » donne GP, « Awa » donne AW. */
export function initialsOf(name: string | null | undefined): string {
  const words = String(name ?? '')
    .split(/[\s'’.-]+/)
    .filter(Boolean)
  const strong = words.filter((word) => !SMALL_WORDS.has(word.toLowerCase()))
  const list = strong.length > 0 ? strong : words
  if (list.length === 0) return '?'
  const [first, second] = list
  return (second ? first[0] + second[0] : first.slice(0, 2)).toUpperCase()
}

function toneOf(name: string): string {
  let sum = 0
  for (const letter of name) sum = (sum * 31 + (letter.codePointAt(0) ?? 0)) % 9973
  return AVATAR_TONES[sum % AVATAR_TONES.length]
}

/**
 * Carré d'initiales : la couleur dépend du nom, donc un client garde la sienne sur toutes les pages. `children` : une icône
 * à la place des initiales (catégorie d'un service).
 */
export function InitialsAvatar({ name, className, children }: { name: string | null | undefined; className?: string; children?: React.ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-[38px] shrink-0 items-center justify-center rounded-xl text-[13.5px] font-bold [&_svg]:size-[46%]',
        toneOf(String(name ?? '')),
        className,
      )}
    >
      {children ?? initialsOf(name)}
    </span>
  )
}
