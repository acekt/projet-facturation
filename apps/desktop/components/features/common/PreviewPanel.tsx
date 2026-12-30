"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { TONE_SOFT, type Tone } from "@workspace/ui/components/icon-tile"
import { cn } from "@/lib/utils"

export interface PreviewPanelProps {
  /** « Aperçu de la facture ». */
  label: string
  /** Scène du haut : la carte de visite ou l'article sur le bleu, la feuille d'un document sur son fond doux. */
  stage: React.ReactNode
  stageClassName?: string
  title: string
  subtitle: React.ReactNode
  amount?: React.ReactNode
  amountLabel?: string
  /** Précision propre à la rubrique, entre le montant et la phrase : la jauge de stock d'un article. */
  children?: React.ReactNode
  /** Ce qu'il faut savoir maintenant : échéance, retard, seuil atteint. */
  note?: { text: React.ReactNode; tone: Tone; icon: LucideIcon }
  /** L'action la plus probable pour cet état. */
  primary: { label: string; icon?: LucideIcon; onClick: () => void }
  /** Boutons carrés à droite de l'action principale, dont le menu « … ». */
  actions?: React.ReactNode
}

/**
 * Colonne d'aperçu d'une liste : l'élément choisi, puis ce qu'il y a à faire (ADR-0109). Masquée quand la liste n'a plus
 * la place (`@container/liste`) ; un clic sur une ligne ouvre alors la fiche.
 */
export const PreviewPanel = React.forwardRef<HTMLElement, PreviewPanelProps>(function PreviewPanel(
  { label, stage, stageClassName, title, subtitle, amount, amountLabel, children, note, primary, actions },
  ref
) {
  const NoteIcon = note?.icon
  const PrimaryIcon = primary.icon
  return (
    <section
      ref={ref}
      aria-label={label}
      className="panel hidden w-81 shrink-0 flex-col overflow-hidden [--feuille:.315] @min-[850px]/liste:flex @min-[980px]/liste:w-93 @min-[980px]/liste:[--feuille:.369]"
    >
      <div
        className={cn(
          "relative flex min-h-0 flex-1 justify-center overflow-hidden bg-[radial-gradient(90%_70%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)]",
          stageClassName
        )}
      >
        {stage}
      </div>
      <div className="flex shrink-0 flex-col px-5 pt-4 pb-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="line-clamp-2 text-lg leading-snug font-bold tracking-[-0.015em] break-words" title={title}>
              {title}
            </h2>
            <p className="truncate text-sm text-muted-foreground tabular-nums">{subtitle}</p>
          </div>
          {amount !== undefined && (
            <div className="shrink-0 text-right whitespace-nowrap">
              <p className="text-2xl leading-[1.2] font-bold tracking-[-0.03em] tabular-nums">{amount}</p>
              <p className="text-xs text-muted-foreground">{amountLabel}</p>
            </div>
          )}
        </div>
        {children}
        {note && NoteIcon && (
          <div className={cn("mt-3.5 flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm font-medium", TONE_SOFT[note.tone])}>
            <NoteIcon aria-hidden="true" className="size-4.5 shrink-0" />
            <p className="min-w-0 text-pretty">{note.text}</p>
          </div>
        )}
        <div className="mt-4 flex gap-2">
          <Button type="button" className="min-w-0 flex-1" onClick={primary.onClick}>
            {PrimaryIcon && <PrimaryIcon />}
            <span className="truncate">{primary.label}</span>
          </Button>
          {actions}
        </div>
      </div>
    </section>
  )
})
