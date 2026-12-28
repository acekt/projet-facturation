"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"
import { Button } from "@workspace/ui/components/button"

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: React.ReactNode
  /** Champs complémentaires (motif, mode de règlement…). */
  children?: React.ReactNode
  confirmLabel: string
  /** Libellé pendant l'opération (« Suppression… »). */
  pendingLabel: string
  cancelLabel?: string
  tone?: "destructive" | "default"
  confirmDisabled?: boolean
  /** Retourne `false` si l'opération a échoué : la fenêtre reste ouverte. */
  onConfirm: () => Promise<boolean | void> | boolean | void
}

/**
 * Confirmation d'une action sensible (ADR-0106). La fenêtre reste ouverte pendant l'opération, bloque le double
 * clic, et ne se ferme qu'en cas de succès. Avant, chaque page avait la sienne et se fermait avant la réponse.
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  confirmLabel,
  pendingLabel,
  cancelLabel = "Annuler",
  tone = "destructive",
  confirmDisabled = false,
  onConfirm,
}: ConfirmDialogProps) {
  const [pending, setPending] = React.useState(false)
  const lockRef = React.useRef(false)

  const handleConfirm = async () => {
    if (lockRef.current) return
    lockRef.current = true
    setPending(true)
    try {
      const result = await onConfirm()
      if (result !== false) onOpenChange(false)
    } finally {
      lockRef.current = false
      setPending(false)
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => { if (!next && !lockRef.current) onOpenChange(false) }}>
      <AlertDialogContent className="bg-card border-border">
        <AlertDialogHeader>
          <AlertDialogTitle className="text-foreground">{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <Button
            type="button"
            variant={tone === "destructive" ? "destructive" : "default"}
            onClick={handleConfirm}
            disabled={pending || confirmDisabled}
            className="cursor-pointer"
          >
            {pending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
