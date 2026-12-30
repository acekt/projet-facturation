"use client"

import * as React from "react"
import { cn } from "@workspace/ui/lib/utils"

/** Carte de page : un titre, une précision si elle est utile, un lien ou un réglage à droite. */
export function SectionCard({
  title,
  hint,
  action,
  children,
  className,
  ...props
}: Omit<React.ComponentProps<"section">, "title"> & {
  title: string
  hint?: React.ReactNode
  action?: React.ReactNode
}) {
  const titleId = React.useId()
  return (
    <section aria-labelledby={titleId} className={cn("panel min-w-0 px-6 pt-4 pb-5", className)} {...props}>
      <div className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 id={titleId} className="title-card min-w-0 pt-1 text-foreground">
            {title}
          </h2>
          {action}
        </div>
        {hint && <p className="text-sm text-pretty text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </section>
  )
}

/** À poser sur un lien quand la carte mène à une autre page (Hub). */
export const cardLinkClassName =
  "-mr-1.5 inline-flex min-h-9 shrink-0 cursor-pointer items-center rounded-md px-1.5 text-sm font-semibold text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring"

/** Lien de carte : « Toutes les factures ». */
export function CardLink({ className, ...props }: React.ComponentProps<"button">) {
  return <button type="button" className={cn(cardLinkClassName, className)} {...props} />
}

/** Phrase d'une carte sans contenu : ce qui s'y affichera, ou pourquoi c'est une bonne nouvelle. */
export function CardEmpty({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface-sunken px-4 py-4 text-sm text-muted-foreground">
      {icon}
      <p className="min-w-0 text-pretty">{children}</p>
    </div>
  )
}
