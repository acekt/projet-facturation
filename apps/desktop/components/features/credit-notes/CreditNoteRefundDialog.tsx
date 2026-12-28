"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { Label } from "@workspace/ui/components/label"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { getCreditNoteRefundPreview } from "@/app/actions/credit-note.actions"
import { DEFAULT_PAYMENT_METHODS } from "@/lib/constants/payment-methods"
import { toUserMessage } from "@/lib/utils/action-error"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { formatCurrency } from "@/lib/utils"
import type { CreditNote } from "@/lib/store"

type Preview = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; refundable: number; noteTotal: number }

interface CreditNoteRefundDialogProps {
  creditNote: CreditNote | null
  onOpenChange: (open: boolean) => void
  /** Retourne `false` si le remboursement a échoué : la fenêtre reste ouverte. */
  onConfirm: (note: CreditNote, paymentMethod: string) => Promise<boolean>
}

/**
 * Remboursement d'un avoir (ADR-0106). Avant, un clic dans le menu sortait l'argent de la caisse sans confirmation,
 * toujours en « Virement Bancaire », et le montant réel n'était connu qu'après coup.
 */
export function CreditNoteRefundDialog({ creditNote, onOpenChange, onConfirm }: CreditNoteRefundDialogProps) {
  const [preview, setPreview] = React.useState<Preview>({ state: "loading" })
  const [paymentMethod, setPaymentMethod] = React.useState("")
  const noteId = creditNote?.id

  React.useEffect(() => {
    if (!noteId) return
    let active = true
    setPreview({ state: "loading" })
    setPaymentMethod("")
    getCreditNoteRefundPreview(noteId)
      .then((res) => {
        if (!active) return
        if (res.success && res.data) setPreview({ state: "ready", ...res.data })
        else setPreview({ state: "error", message: toUserMessage(res.error, "Le montant à rembourser n'a pas pu être calculé.") })
      })
      .catch(() => active && setPreview({ state: "error", message: "Le montant à rembourser n'a pas pu être calculé." }))
    return () => {
      active = false
    }
  }, [noteId])

  const isReady = preview.state === "ready"

  return (
    <ConfirmDialog
      open={creditNote !== null}
      onOpenChange={onOpenChange}
      tone="default"
      title={`Rembourser l'avoir ${displayDocumentNumber(creditNote?.number)} ?`}
      description={`La somme rendue à ${creditNote?.clientName || "ce client"} sera inscrite en sortie dans le livre des comptes. Cette action est définitive.`}
      confirmLabel={isReady ? `Rembourser ${formatCurrency(preview.refundable)}` : "Rembourser"}
      pendingLabel="Remboursement…"
      confirmDisabled={!isReady || !paymentMethod.trim()}
      onConfirm={() => (creditNote ? onConfirm(creditNote, paymentMethod.trim()) : true)}
    >
      {preview.state === "loading" && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="w-4 h-4 animate-spin" /> Calcul du montant à rembourser…
        </p>
      )}
      {preview.state === "error" && (
        <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
          {preview.message}
        </p>
      )}
      {isReady && (
        <div className="space-y-4">
          <dl className="rounded-lg border border-border bg-secondary/40 p-3 text-sm space-y-1.5">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted-foreground">Montant de l&apos;avoir</dt>
              <dd className="tabular-nums text-foreground">{formatCurrency(preview.noteTotal)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 font-semibold">
              <dt>À rembourser</dt>
              <dd className="tabular-nums">{formatCurrency(preview.refundable)}</dd>
            </div>
          </dl>
          {preview.refundable < preview.noteTotal && (
            <p className="text-xs text-muted-foreground">
              Le remboursement est limité à ce que le client a payé en trop. Le reste de l&apos;avoir réduit ce qu&apos;il devait encore.
            </p>
          )}
          <div className="space-y-2">
            <Label htmlFor="refund-method" className="text-muted-foreground">
              Mode de règlement <span className="text-destructive">*</span>
            </Label>
            <EditableSelect
              id="refund-method"
              groupKey="payment_method"
              value={paymentMethod}
              onChange={setPaymentMethod}
              defaultOptions={[...DEFAULT_PAYMENT_METHODS]}
              placeholder="Choisir le mode de règlement"
              addPlaceholder="Nouveau mode de règlement..."
            />
          </div>
        </div>
      )}
    </ConfirmDialog>
  )
}
