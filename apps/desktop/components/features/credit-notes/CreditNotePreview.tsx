"use client"

import * as React from "react"
import { HandCoins, Send } from "lucide-react"
import { DocumentPreview } from "@/components/features/common/DocumentPreview"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import type { CreditNote } from "@/lib/store"
import { formatCurrency, formatNumberOnly } from "@/lib/utils"
import { getCreditNoteNatureInfo, type InvoiceStatusInfo } from "@/lib/utils/credit-note-status"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export"
import { NATURE_LOOK } from "./CreditNoteNatureBadge"
import { CreditNoteActionsMenu, isRefundable, type CreditNoteHandlers } from "./CreditNoteViews"

/** Ce que l'avoir a changé, en une phrase. Le texte vient de la règle de classement : il ne peut pas la contredire. */
export function creditNoteEffect(note: CreditNote, invoiceInfo: InvoiceStatusInfo | null): React.ReactNode {
  const nature = getCreditNoteNatureInfo(note, invoiceInfo)
  if (nature.key !== "deducted" || !invoiceInfo) return nature.description
  // Ni le numéro ni le montant ne se coupent en fin de ligne.
  return (
    <>
      Déduit de la facture <span className="whitespace-nowrap">{resolveCreditNoteInvoiceNumber(note, undefined, invoiceInfo)}</span>.{" "}
      {invoiceInfo.remainingAmount === 0 ? "Plus rien à payer." : <>Reste <span className="whitespace-nowrap">{formatCurrency(invoiceInfo.remainingAmount)}</span> à payer.</>}
    </>
  )
}

interface CreditNotePreviewProps extends CreditNoteHandlers {
  note: CreditNote
  invoiceInfo: InvoiceStatusInfo | null
  isDownloading: string | null
}

/** Aperçu de l'avoir choisi dans la liste. */
export const CreditNotePreview = React.forwardRef<HTMLElement, CreditNotePreviewProps>(function CreditNotePreview(
  { note, invoiceInfo, isDownloading, ...handlers },
  ref
) {
  const [isSharing, setIsSharing] = React.useState(false)
  const { key } = getCreditNoteNatureInfo(note, invoiceInfo)
  // Un crédit gardé à la demande du client peut encore être remboursé, mais ce n'est pas la suite attendue.
  const primary =
    key === "to_refund" && isRefundable(note, handlers)
      ? { label: "Rembourser", icon: HandCoins, onClick: () => handlers.onRefund?.(note) }
      : { label: "Envoyer au client", icon: Send, onClick: () => setIsSharing(true) }

  return (
    <>
      <DocumentPreview
        ref={ref}
        label="Aperçu de l'avoir"
        type="avoir"
        data={note}
        title={note.clientName || "Sans client"}
        number={displayDocumentNumber(note.number)}
        amount={formatNumberOnly(note.total)}
        amountLabel="FCFA TTC"
        note={{ text: creditNoteEffect(note, invoiceInfo), ...NATURE_LOOK[key] }}
        primary={primary}
        onExpand={() => handlers.onPreview(note)}
        onDownload={() => handlers.onDownloadPDF(note)}
        isDownloading={isDownloading === note.id}
        menu={<CreditNoteActionsMenu note={note} isDownloading={isDownloading} onShare={() => setIsSharing(true)} look="outline" {...handlers} />}
      />
      {isSharing && <ShareDocumentModal open onOpenChange={(open) => !open && setIsSharing(false)} document={note} type="credit_note" />}
    </>
  )
})
