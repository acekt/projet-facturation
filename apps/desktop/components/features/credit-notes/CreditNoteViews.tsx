"use client"

import * as React from "react"
import { CalendarDays, Download, Eye, FileText, HandCoins, Info, MoreHorizontal, Send, Undo2 } from "lucide-react"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import { Button } from "@workspace/ui/components/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  DateCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table"
import { InitialsAvatar } from "@workspace/ui/components/icon-tile"
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row"
import type { CreditNote } from "@/lib/store"
import { formatCurrency, formatDate, formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { formatDayInWords } from "@/lib/utils/date-time"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export"
import { displayCreditNoteReason, getCreditNoteNatureInfo, type InvoiceStatusInfo } from "@/lib/utils/credit-note-status"
import { ListEmptyState } from "@/components/features/common/ListPanel"
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard"
import { CreditNoteNatureBadge } from "./CreditNoteNatureBadge"

/** Actions proposées sur un avoir, communes à la liste et à l'aperçu. */
export interface CreditNoteHandlers {
  onViewDetails: (note: CreditNote) => void
  onPreview: (note: CreditNote) => void
  onDownloadPDF: (note: CreditNote) => void
  onRefund?: (note: CreditNote) => void
  /** Mission 09, lot 1 : remboursement réservé à l'administrateur et limité au trop-perçu réel. */
  canRefund?: (note: CreditNote) => boolean
}

interface CreditNoteViewsProps extends CreditNoteHandlers {
  creditNotes: CreditNote[]
  viewFormat: "table" | "horizontal" | "block"
  isDownloading: string | null
  getInvoiceStatusInfo: (invoiceId: string) => InvoiceStatusInfo | null
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser. */
  isFiltered?: boolean
  onResetFilters?: () => void
  /** Avoir montré dans l'aperçu voisin. */
  selectedId?: string
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche. */
  onOpen?: (note: CreditNote) => void
  /** Absent si la personne n'a pas le droit d'émettre un avoir. */
  onCreate?: () => void
}

/** « Rembourser » n'est proposé que sur un avoir ouvert, à qui en a le droit, et s'il existe un trop-perçu. */
export function isRefundable(note: CreditNote, { onRefund, canRefund }: Pick<CreditNoteHandlers, "onRefund" | "canRefund">): boolean {
  return (note.status || "").toLowerCase() === "open" && Boolean(onRefund) && (!canRefund || canRefund(note))
}

interface CreditNoteActionsMenuProps extends CreditNoteHandlers {
  note: CreditNote
  isDownloading: string | null
  onShare: (note: CreditNote) => void
  /** Bouton encadré dans l'aperçu, discret dans la liste. */
  look?: "ghost" | "outline"
}

/** Menu « … » d'un avoir. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function CreditNoteActionsMenu({ note, isDownloading, onShare, look = "ghost", ...on }: CreditNoteActionsMenuProps) {
  const after = (action: () => void) => () => setTimeout(action, 0)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={look} size={look === "outline" ? "icon" : "icon-sm"} className={look === "ghost" ? "text-muted-foreground" : undefined}>
          <MoreHorizontal />
          <span className="sr-only">Actions de l'avoir {note.number}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={after(() => on.onViewDetails(note))}>
          <Info /> Voir les détails
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onPreview(note))}>
          <Eye /> Aperçu du document (A4)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onDownloadPDF(note))} disabled={isDownloading === note.id}>
          <Download /> {isDownloading === note.id ? "Génération…" : "Télécharger PDF"}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => onShare(note))}>
          <Send /> Envoyer au client
        </DropdownMenuItem>
        {isRefundable(note, on) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={after(() => on.onRefund?.(note))}>
              <HandCoins className="text-turquoise-ink" /> Rembourser le client…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function CreditNoteViews({
  creditNotes,
  viewFormat,
  isDownloading,
  getInvoiceStatusInfo,
  isFiltered = false,
  onResetFilters,
  selectedId,
  onOpen,
  onCreate,
  ...handlers
}: CreditNoteViewsProps) {
  const [sharingCreditNote, setSharingCreditNote] = React.useState<CreditNote | null>(null)
  const todayIso = getLocalTodayIso()
  const open = onOpen ?? handlers.onViewDetails

  const actionsOf = (note: CreditNote) => (
    <CreditNoteActionsMenu note={note} isDownloading={isDownloading} onShare={setSharingCreditNote} {...handlers} />
  )

  const rows = creditNotes.map((note) => {
    const invoiceInfo = getInvoiceStatusInfo(note.invoiceId)
    return {
      note,
      invoiceInfo,
      nature: getCreditNoteNatureInfo(note, invoiceInfo),
      number: displayDocumentNumber(note.number),
      invoiceNumber: resolveCreditNoteInvoiceNumber(note, undefined, invoiceInfo),
    }
  })
  const listKey = creditNotes[0]?.id ?? "vide"

  return (
    <>
      {rows.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ListEmptyState
            icon={Undo2}
            illustration="pieces"
            title="Aucun avoir"
            isFiltered={isFiltered}
            description="Un avoir annule ou rectifie une facture déjà émise. Créez-en un ici ou depuis le menu d'une facture."
            onReset={onResetFilters}
            createLabel="Nouvel avoir"
            onCreate={onCreate}
          />
        </div>
      ) : viewFormat === "horizontal" ? (
        <EntityList layout="horizontal" resetKey={listKey}>
          {rows.map(({ note, nature, number, invoiceNumber }, index) => (
            <EntityRow
              key={note.id}
              entityId={note.id}
              index={index}
              icon={<InitialsAvatar name={note.clientName} />}
              title={note.clientName || "Sans client"}
              badge={<CreditNoteNatureBadge nature={nature} />}
              subtitle={`${number} du ${formatDate(note.date)}, sur la facture ${invoiceNumber}`}
              valueLabel="Montant TTC"
              value={formatCurrency(note.total)}
              actions={actionsOf(note)}
            />
          ))}
        </EntityList>
      ) : viewFormat === "block" ? (
        <EntityList layout="block" resetKey={listKey}>
          {rows.map(({ note, nature, number, invoiceNumber, invoiceInfo }, index) => (
            <EntityCard
              key={note.id}
              entityId={note.id}
              index={index}
              icon={<InitialsAvatar name={note.clientName} />}
              badge={<CreditNoteNatureBadge nature={nature} />}
              actions={actionsOf(note)}
              title={note.clientName || "Sans client"}
              titleText={note.clientName}
              footerLabel="Montant TTC"
              footerValue={formatCurrency(note.total)}
            >
              <p className="truncate tabular-nums" title={note.number}>{number}</p>
              <EntityCardLine icon={<CalendarDays />}>
                <span className="tabular-nums">Émis le {formatDate(note.date)}</span>
              </EntityCardLine>
              <EntityCardLine icon={<FileText />} title={`Facture ${invoiceNumber}`}>
                <span className="tabular-nums">
                  Facture {invoiceNumber}
                  {invoiceInfo && (invoiceInfo.remainingAmount === 0 ? ", plus rien à payer" : `, reste ${formatCurrency(invoiceInfo.remainingAmount)}`)}
                </span>
              </EntityCardLine>
            </EntityCard>
          ))}
        </EntityList>
      ) : (
        <DataTable variant="list" aria-label="Avoirs">
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell className="@max-[619px]/tableau:hidden">Émis le</DataTableHeaderCell>
              <DataTableHeaderCell>État</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Montant TTC</DataTableHeaderCell>
              <DataTableHeaderCell className="w-px @min-[940px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody onKeyDown={moveBetweenRows}>
            {rows.map(({ note, nature, number, invoiceNumber }) => {
              const day = formatDayInWords(note.date, todayIso)
              const reason = displayCreditNoteReason(note.reason)
              return (
                <DataTableRow key={note.id} data-entity-id={note.id} selected={note.id === selectedId}>
                  <LeadCell
                    media={<InitialsAvatar name={note.clientName} className="size-10" />}
                    title={note.clientName || "Sans client"}
                    titleText={note.clientName}
                    subtitle={
                      <>
                        {number}
                        <span className="@min-[620px]/tableau:hidden">, {day}</span>
                        <span className="@max-[759px]/tableau:hidden">, facture {invoiceNumber}</span>
                        {reason && <span className="@max-[1019px]/tableau:hidden">, {reason}</span>}
                      </>
                    }
                    selected={note.id === selectedId}
                    onOpen={() => open(note)}
                  />
                  <DateCell className="@max-[619px]/tableau:hidden">{day}</DateCell>
                  <DataTableCell className="py-2 whitespace-nowrap">
                    <CreditNoteNatureBadge nature={nature} />
                  </DataTableCell>
                  <AmountCell data-end="">{formatNumberOnly(note.total)}</AmountCell>
                  <ActionsCell className="@min-[940px]/liste:hidden">{actionsOf(note)}</ActionsCell>
                </DataTableRow>
              )
            })}
          </DataTableBody>
        </DataTable>
      )}
      {sharingCreditNote && (
        <ShareDocumentModal
          open={!!sharingCreditNote}
          onOpenChange={(isOpen) => !isOpen && setSharingCreditNote(null)}
          document={sharingCreditNote}
          type="credit_note"
        />
      )}
    </>
  )
}
