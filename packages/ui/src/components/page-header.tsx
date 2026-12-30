import * as React from "react"

import { cn } from "@workspace/ui/lib/utils"
import { Illustration, type IllustrationName } from "@workspace/ui/components/illustration"

export interface PageHeaderProps {
  title: string
  /** Une phrase utile : l'état de la rubrique plutôt que sa définition. */
  description?: React.ReactNode
  /** Objet 3D de la rubrique. Masqué quand la fenêtre est petite, pour laisser la place à la liste. */
  illustration?: IllustrationName
  badge?: React.ReactNode
  actions?: React.ReactNode
  sortSelector?: React.ReactNode
  className?: string
}

/** En-tête commun au poste et au Hub. */
export function PageHeader({ title, description, illustration, badge, actions, sortSelector, className }: PageHeaderProps) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-5 gap-y-4", className)}>
      {illustration && (
        <Illustration
          name={illustration}
          // Affiché en même temps que le titre : décodé à part, l'objet arrivait un instant après le reste de la page.
          decoding="sync"
          // Décalé vers le bas : un objet haut (caisse à outils, cloche) serait coupé par le bord de la page.
          className="relative top-1.5 -my-2 -ml-1 hidden size-[84px] shrink-0 min-[1000px]:[@media(min-height:700px)]:block"
        />
      )}
      <div className="min-w-0 flex-1 basis-[300px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 className="text-3xl font-bold tracking-[-0.025em] text-foreground">{title}</h1>
          {badge}
        </div>
        {description && <p className="pt-1 text-base text-pretty text-muted-foreground">{description}</p>}
      </div>
      {(actions || sortSelector) && (
        <div className="flex flex-wrap items-center gap-2.5">
          {sortSelector}
          {actions}
        </div>
      )}
    </div>
  )
}
