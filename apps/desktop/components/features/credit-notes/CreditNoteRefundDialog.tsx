"use client"

import * as React from "react"
import { Info, Loader2, TriangleAlert } from "lucide-react"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { DetailsNote, DetailsRows } from "@/components/features/common/DetailsDialog"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { FieldRow } from "@/components/features/common/FieldRow"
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
      title={`Rembourser l'avoir ${displayDocumentNumber(creditNote?.number)}\u00a0?`}
      description={`La somme rendue à ${creditNote?.clientName || "ce client"} sera inscrite en sortie dans le livre des comptes. Cette action est définitive.`}
      confirmLabel={isReady ? `Rembourser ${formatCurrency(preview.refundable)}` : "Rembourser"}
      pendingLabel="Remboursement…"
      confirmDisabled={!isReady || !paymentMethod.trim()}
      onConfirm={() => (creditNote ? onConfirm(creditNote, paymentMethod.trim()) : true)}
    >
      {preview.state === "loading" && (
        <p className="flex items-center gap-2.5 text-sm text-muted-foreground" role="status">
          <Loader2 aria-hidden="true" className="size-[18px] animate-spin motion-reduce:animate-none" /> Calcul du montant à rembourser…
        </p>
      )}
      {preview.state === "error" && (
        <div role="alert">
          <DetailsNote icon={TriangleAlert} tone="corail">{preview.message}</DetailsNote>
        </div>
      )}
      {isReady && (
        <div className="space-y-4">
          <DetailsRows
            rows={[
              ["Montant de l'avoir", <span key="avoir" className="tabular-nums">{formatCurrency(preview.noteTotal)}</span>],
              ["À rembourser", <span key="rendu" className="text-lg font-bold tabular-nums">{formatCurrency(preview.refundable)}</span>],
            ]}
          />
          {preview.refundable < preview.noteTotal && (
            <DetailsNote icon={Info}>
              Le remboursement est limité à ce que le client a payé en trop. Le reste de l&apos;avoir réduit ce qu&apos;il devait encore.
            </DetailsNote>
          )}
          <FieldRow id="refund-method" label="Mode de règlement" required>
            {(aria) => (
              <EditableSelect
                {...aria}
                groupKey="payment_method"
                value={paymentMethod}
                onChange={setPaymentMethod}
                defaultOptions={[...DEFAULT_PAYMENT_METHODS]}
                placeholder="Choisir le mode de règlement"
                addPlaceholder="Nouveau mode de règlement"
              />
            )}
          </FieldRow>
        </div>
      )}
    </ConfirmDialog>
  )
}
