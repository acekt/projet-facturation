"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog"
import { TONE_SOFT, type Tone } from "@workspace/ui/components/icon-tile"
import { cn } from "@workspace/ui/lib/utils"

/** Tête de fenêtre : icône ou initiales, titre, état, précision. Commune aux fiches et aux formulaires. */
export function DialogHead({ media, title, description, status }: { media?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; status?: React.ReactNode }) {
  return (
    <div className="flex shrink-0 items-center gap-4 pt-5 pr-16 pb-4 pl-6">
      {media}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <DialogTitle className="min-w-0 break-words">{title}</DialogTitle>
          {status}
        </div>
        {description && <DialogDescription className="pt-0.5 text-pretty break-words">{description}</DialogDescription>}
      </div>
    </div>
  )
}

/** Pied de fenêtre : les actions, toujours visibles sous un contenu qui défile. */
export const dialogFootClassName = "flex shrink-0 flex-wrap items-center justify-end gap-2.5 border-t border-border bg-surface-sunken px-6 py-4"

/** Fiche d'un élément (facture, devis, avoir, service, écriture) : même en-tête, mêmes marges, même pied (ADR-0109). */
export function DetailsDialog({
  open,
  onOpenChange,
  media,
  title,
  description,
  status,
  footer,
  children,
  className,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Initiales du client ou icône de la rubrique. */
  media?: React.ReactNode
  title: string
  description: React.ReactNode
  /** Étiquette d'état, à côté du titre. */
  status?: React.ReactNode
  footer: React.ReactNode
  children: React.ReactNode
  /** Largeur, si elle diffère. */
  className?: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("flex max-h-[88vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-2xl", className)}>
        <DialogHead media={media} title={title} description={description} status={status} />
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 pt-1 pb-6">{children}</div>
        <div className={dialogFootClassName}>{footer}</div>
      </DialogContent>
    </Dialog>
  )
}

const FACT_TONES = { turquoise: "text-turquoise-ink", corail: "text-corail-ink", ambre: "text-ambre-ink" } as const

export interface Fact {
  label: string
  value: React.ReactNode
  tone?: keyof typeof FACT_TONES
}

/** Les chiffres d'une fiche, sur une seule plaque. */
export function FactStrip({ facts }: { facts: Fact[] }) {
  return (
    <dl
      style={{ "--faits": facts.length } as React.CSSProperties}
      className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-[repeat(var(--faits),minmax(0,1fr))] max-sm:[&>*:last-child:nth-child(odd)]:col-span-2"
    >
      {facts.map(({ label, value, tone }) => (
        <div key={label} className="min-w-0 bg-surface-sunken px-4 py-3">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className={cn("pt-0.5 text-base font-bold whitespace-nowrap text-foreground tabular-nums", tone && FACT_TONES[tone])}>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Partie d'une fiche : un titre, une action facultative à droite. */
export function DetailsSection({ title, action, children }: { title: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  const titleId = React.useId()
  return (
    <section aria-labelledby={titleId}>
      <div className="flex min-h-9 items-center justify-between gap-3 pb-1.5">
        <h3 id={titleId} className="text-base font-bold tracking-[-0.01em] text-foreground">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

/**
 * Lignes « libellé, valeur ». La valeur cède la place la première, mais garde de quoi rester lisible : dans une carte
 * étroite, un long libellé la réduisait à une lettre par ligne.
 */
export function DetailsRows({ rows }: { rows: ReadonlyArray<readonly [label: string, value: React.ReactNode]> }) {
  return (
    <dl className="divide-y divide-border text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-baseline justify-between gap-5 py-2.5">
          <dt className="min-w-0 shrink text-muted-foreground">{label}</dt>
          <dd className="min-w-20 shrink-[999] text-right font-medium break-words text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** Phrase mise en avant : ce que cet état implique, ou pourquoi une action n'est pas proposée. */
export function DetailsNote({ icon: Icon, tone = "royal", children }: { icon: LucideIcon; tone?: Tone; children: React.ReactNode }) {
  return (
    <div role="note" className={cn("flex items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium", TONE_SOFT[tone])}>
      <Icon aria-hidden="true" className="mt-0.5 size-[18px] shrink-0" />
      <div className="min-w-0 text-pretty">{children}</div>
    </div>
  )
}
