"use client"

import * as React from "react"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"

interface UnsavedChangesDialogProps {
  showPrompt: boolean
  confirmLeave: () => void
  cancelLeave: () => void
  /** Ce qui serait perdu : « cette facture », « cet utilisateur »… */
  subject?: string
}

/** Fenêtre affichée quand on quitte un formulaire non enregistré (avec `useUnsavedChangesGuard`). */
export function UnsavedChangesDialog({ showPrompt, confirmLeave, cancelLeave, subject }: UnsavedChangesDialogProps) {
  return (
    <ConfirmDialog
      open={showPrompt}
      onOpenChange={(open) => { if (!open) cancelLeave() }}
      title="Quitter sans enregistrer&nbsp;?"
      description={
        subject
          ? `Les modifications apportées à ${subject} ne sont pas enregistrées. Elles seront perdues.`
          : "Vos modifications ne sont pas enregistrées. Elles seront perdues."
      }
      confirmLabel="Quitter sans enregistrer"
      pendingLabel="Fermeture…"
      cancelLabel="Continuer la saisie"
      onConfirm={() => {
        confirmLeave()
        // La page est déjà quittée : ne pas déclencher l'annulation en refermant la fenêtre.
        return false
      }}
    />
  )
}
