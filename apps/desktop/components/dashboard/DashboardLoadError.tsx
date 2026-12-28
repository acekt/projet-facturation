"use client"

import { AlertCircle, RefreshCw } from "lucide-react"
import { Button } from "@workspace/ui/components/button"

/** Lecture des indicateurs impossible : on le dit et on propose de réessayer, au lieu d'afficher des zéros. */
export function DashboardLoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
    >
      <span className="flex items-center gap-2 font-medium">
        <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
        {message}
      </span>
      <Button variant="outline" size="sm" className="h-7 text-xs" onClick={onRetry}>
        <RefreshCw className="mr-1.5 h-3.5 w-3.5" aria-hidden="true" />
        Réessayer
      </Button>
    </div>
  )
}
