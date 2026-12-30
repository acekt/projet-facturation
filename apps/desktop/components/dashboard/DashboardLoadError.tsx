"use client"

import { AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"

/** Lecture des indicateurs impossible : on le dit et on propose de réessayer, au lieu d'afficher des zéros. */
export function DashboardLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="panel flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5 pr-3.5 pl-5">
      <IconBubble icon={AlertCircle} tone="corail" />
      <p className="min-w-0 flex-1 basis-60 text-sm">
        <strong className="font-semibold">{message}</strong>{" "}
        <span className="text-muted-foreground">Les derniers chiffres connus restent affichés.</span>
      </p>
      <Button variant="outline" size="sm" onClick={onRetry}>
        <RefreshCw aria-hidden="true" />
        Réessayer
      </Button>
    </div>
  )
}
