'use client'

import * as React from 'react'

import { cn } from '@workspace/ui/lib/utils'

/** Une ligne, coupée si elle est trop longue ; sur un téléphone, deux : un nom coupé à dix lettres ne dit plus rien. */
const CUT = 'truncate max-sm:line-clamp-2 max-sm:whitespace-normal'
const OPEN_CLASS = cn('block w-full cursor-pointer text-left text-[15px] leading-snug font-semibold text-foreground outline-none', CUT)

/**
 * Première cellule d'une ligne de liste : initiales ou icône, nom, précision. Le nom est un bouton, ou un lien, qui couvre
 * toute la ligne (classe `list-table` de `theme.css`) : on clique n'importe où, le clavier ne rencontre qu'un arrêt par ligne.
 */
export function LeadCell({
  media,
  title,
  titleText,
  subtitle,
  onOpen,
  link,
  selected = false,
  className,
}: {
  media?: React.ReactNode
  title: React.ReactNode
  /** Texte complet en infobulle quand le nom est coupé. */
  titleText?: string
  subtitle?: React.ReactNode
  onOpen?: () => void
  /** À la place de `onOpen`, quand la ligne mène à une page : `<Link href="…" />`, sans contenu. */
  link?: React.ReactElement<React.ComponentProps<'a'>>
  /** Ligne montrée dans l'aperçu voisin. */
  selected?: boolean
  className?: string
}) {
  return (
    <th scope="row" className={cn('w-full max-w-0 py-2 pr-3 pl-3.5 text-left align-middle font-normal', className)}>
      <span className="flex min-w-0 items-center gap-3">
        {media}
        <span className="min-w-0 flex-1">
          {link ? (
            React.cloneElement(link, { 'data-slot': 'row-open', title: titleText, className: OPEN_CLASS } as React.ComponentProps<'a'>, title)
          ) : onOpen ? (
            <button
              type="button"
              data-slot="row-open"
              aria-current={selected ? 'true' : undefined}
              title={titleText}
              onClick={onOpen}
              className={OPEN_CLASS}
            >
              {title}
            </button>
          ) : (
            <span className={cn('block text-[15px] leading-snug font-semibold text-foreground', CUT)} title={titleText}>
              {title}
            </span>
          )}
          {subtitle && <span className={cn('block text-[13.5px] leading-snug text-muted-foreground tabular-nums', CUT)}>{subtitle}</span>}
        </span>
      </span>
    </th>
  )
}

/** À poser sur `<tbody>` : flèches haut et bas pour passer d'une ligne à l'autre. */
export function moveBetweenRows(event: React.KeyboardEvent<HTMLElement>) {
  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
  const rows = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('[data-slot="row-open"]'))
  const at = rows.indexOf(event.target as HTMLElement)
  const next = at < 0 ? undefined : rows[at + (event.key === 'ArrowDown' ? 1 : -1)]
  if (!next) return
  event.preventDefault()
  next.focus()
}
