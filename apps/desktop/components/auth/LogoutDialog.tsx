"use client"

import * as React from "react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { signOut } from "@/lib/auth/sign-out"
import { hasUnsavedChanges } from "@/lib/navigation-guard"

interface LogoutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

/** Confirmation de déconnexion, identique dans le menu latéral et dans la barre du haut. */
export function LogoutDialog({ open, onOpenChange }: LogoutDialogProps) {
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Se déconnecter&nbsp;?"
      description={
        open && hasUnsavedChanges()
          ? "Votre saisie en cours n'est pas enregistrée. Elle sera perdue."
          : "Vous devrez saisir vos identifiants pour revenir dans Facturier."
      }
      confirmLabel="Se déconnecter"
      pendingLabel="Déconnexion…"
      onConfirm={async () => {
        const closed = await signOut()
        if (!closed) toast.error("La déconnexion n'a pas abouti. Réessayez.")
        // La fenêtre reste affichée jusqu'à l'ouverture de l'écran de connexion.
        return false
      }}
    />
  )
}
