"use client"

import { Loader2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"

/** Barre affichée dès qu'un réglage a changé : elle prend sa place sous le formulaire, sans le recouvrir. */
export function SaveBar({ isSaving, onSave, onCancel }: { isSaving: boolean; onSave: () => void; onCancel: () => void }) {
  return (
    <div
      role="region"
      aria-label="Modifications en cours"
      className="mt-3 mb-6 flex shrink-0 animate-in flex-wrap items-center justify-end gap-2.5 rounded-2xl bg-card py-3 pr-3 pl-5 shadow-[0_-2px_24px_-8px_rgba(9,24,66,.22),0_1px_3px_rgba(9,24,66,.1)] duration-200 fade-in-0 slide-in-from-bottom-2 motion-reduce:animate-none"
    >
      <p className="mr-auto min-w-0 text-sm font-semibold text-foreground">Modifications non enregistrées</p>
      <Button type="button" variant="outline" onClick={onCancel} disabled={isSaving}>
        Annuler
      </Button>
      <Button type="button" onClick={onSave} disabled={isSaving} title="Ctrl + S">
        {isSaving && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
        {isSaving ? "Enregistrement…" : "Enregistrer"}
      </Button>
    </div>
  )
}
