"use client"

import * as React from "react"
import type { LucideIcon } from "lucide-react"

import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { Illustration, type IllustrationName } from "@workspace/ui/components/illustration"
import { cn } from "@workspace/ui/lib/utils"

interface EmptyStateProps {
  icon: LucideIcon
  title: string
  description: string
  actionLabel?: string
  onAction?: () => void
  /** Objet 3D à la place de l'icône : rubrique encore vide, première visite. */
  illustration?: IllustrationName
  /** `default` quand l'action crée quelque chose, `outline` quand elle remet des filtres à zéro. */
  actionVariant?: "default" | "outline"
  className?: string
}

export function EmptyState({ icon, title, description, actionLabel, onAction, illustration, actionVariant = "outline", className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center px-4 py-10 text-center", className)}>
      {illustration ? (
        <Illustration name={illustration} className="mb-4 h-32 w-40" />
      ) : (
        <IconBubble icon={icon} tone="neutre" className="mb-4 size-14 [&_svg]:size-6" />
      )}
      <h3 className="title-card text-foreground">{title}</h3>
      <p className="mt-1.5 max-w-md text-sm text-pretty text-muted-foreground">{description}</p>
      {actionLabel && onAction && (
        <Button onClick={onAction} variant={actionVariant} className="mt-5">
          {actionLabel}
        </Button>
      )}
    </div>
  )
}
