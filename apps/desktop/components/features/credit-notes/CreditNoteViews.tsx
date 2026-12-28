"use client"

import * as React from "react"
import {
  Banknote,
  Calendar,
  Download,
  Eye,
  FileText,
  Info,
  MoreVertical,
  RefreshCcw,
  Send,
} from "lucide-react"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import { Button } from "@workspace/ui/components/button"
import { Badge } from "@workspace/ui/components/badge"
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
import type { CreditNote, Invoice } from "@/lib/store"
import { formatCurrency, formatDate, cn } from "@/lib/utils"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export"
import { displayCreditNoteReason, getCreditNoteNatureInfo, type CreditNoteNatureInfo, type InvoiceStatusInfo } from "@/lib/utils/credit-note-status"
import { ListEmptyState } from "@/components/features/common/ListPanel"
import { EntityCard, EntityCardLine, EntityIcon, EntityList, EntityRow } from "@/components/features/common/EntityCard"

export {
  getCreditNoteNatureInfo,
  getEffectiveCreditNoteCategory,
  type CreditNoteNatureInfo,
  type EffectiveCreditNoteCategory,
  type InvoiceStatusInfo,
} from "@/lib/utils/credit-note-status"

interface CreditNoteViewsProps {
  creditNotes: CreditNote[]
  viewFormat: "table" | "horizontal" | "block"
  isDownloading: string | null
  getInvoiceStatusInfo: (invoiceId: string) => InvoiceStatusInfo | null
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser. */
  isFiltered?: boolean
  onResetFilters?: () => void
  /** Absent si la personne n'a pas le droit d'émettre un avoir. */
  onCreate?: () => void
  onViewDetails: (note: CreditNote) => void
  onPreview: (note: CreditNote) => void
  onDownloadPDF: (note: CreditNote) => void
  onRefund?: (note: CreditNote) => void
  /** Mission 09, lot 1 : remboursement réservé à l'administrateur et limité au trop-perçu réel. */
  canRefund?: (note: CreditNote) => boolean
}

interface CreditNoteActionDropdownProps {
  note: CreditNote
  onViewDetails: (note: CreditNote) => void
  onPreview: (note: CreditNote) => void
  onDownloadPDF: (note: CreditNote) => void
  onShare: (note: CreditNote) => void
  onRefund?: (note: CreditNote) => void
  /** Mission 09, lot 1 : remboursement réservé à l'administrateur et limité au trop-perçu réel. */
  canRefund?: (note: CreditNote) => boolean
  isDownloading: string | null
}

function CreditNoteActionDropdown({
  note,
  onViewDetails,
  onPreview,
  onDownloadPDF,
  onShare,
  onRefund,
  canRefund,
  isDownloading,
}: CreditNoteActionDropdownProps) {
  const isOpenNote = (note.status || "").toLowerCase() === "open"
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
        >
          <MoreVertical className="w-4 h-4" />
          <span className="sr-only">Actions de l'avoir {note.number}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-card border-border shadow-lg p-1.5 rounded-xl">
        <DropdownMenuItem
          className="gap-2.5 cursor-pointer font-medium"
          onClick={() => setTimeout(() => { onViewDetails(note) }, 0)}
        >
          <Info className="w-4 h-4 text-primary" /> Voir les détails
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2.5 cursor-pointer"
          onClick={() => setTimeout(() => { onPreview(note) }, 0)}
        >
          <Eye className="w-4 h-4 text-muted-foreground" /> Aperçu du document (A4)
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2.5 cursor-pointer"
          onClick={() => setTimeout(() => { onDownloadPDF(note) }, 0)}
          disabled={isDownloading === note.id}
        >
          <Download className="w-4 h-4 text-muted-foreground" />
          {isDownloading === note.id ? "Génération…" : "Télécharger PDF"}
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2.5 cursor-pointer"
          onClick={() => setTimeout(() => { onShare(note) }, 0)}
        >
          <Send className="w-4 h-4 text-primary" /> Envoyer au client
        </DropdownMenuItem>
        {isOpenNote && onRefund && (!canRefund || canRefund(note)) && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem
              className="gap-2.5 cursor-pointer font-medium"
              onClick={() => setTimeout(() => { onRefund(note) }, 0)}
            >
              <Banknote className="w-4 h-4 text-primary" /> Rembourser le client…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/** Badge de nature d'un avoir, identique dans la liste, les cartes et la fiche. */
export function CreditNoteNatureBadge({ nature }: { nature: CreditNoteNatureInfo }) {
  return <Badge className={cn("font-medium text-xs border whitespace-nowrap", nature.badgeClass)}>{nature.label}</Badge>
}

export function CreditNoteViews({
  creditNotes,
  viewFormat,
  isDownloading,
  getInvoiceStatusInfo,
  isFiltered = false,
  onResetFilters,
  onCreate,
  onViewDetails,
  onPreview,
  onDownloadPDF,
  onRefund,
  canRefund,
}: CreditNoteViewsProps) {
  const [sharingCreditNote, setSharingCreditNote] = React.useState<CreditNote | null>(null)

  const actionsFor = (note: CreditNote) => (
    <CreditNoteActionDropdown
      note={note}
      onViewDetails={onViewDetails}
      onPreview={onPreview}
      onDownloadPDF={onDownloadPDF}
      onShare={setSharingCreditNote}
      onRefund={onRefund}
      canRefund={canRefund}
      isDownloading={isDownloading}
    />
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
            icon={RefreshCcw}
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
              icon={<EntityIcon tone="orange"><RefreshCcw /></EntityIcon>}
              title={<span className="font-mono">{number}</span>}
              badge={<CreditNoteNatureBadge nature={nature} />}
              subtitle={<>{note.clientName || "—"} · {formatDate(note.date)} · Facture {invoiceNumber}</>}
              valueLabel="Montant TTC"
              value={formatCurrency(note.total)}
              actions={actionsFor(note)}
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
              icon={<EntityIcon tone="orange"><RefreshCcw /></EntityIcon>}
              badge={<CreditNoteNatureBadge nature={nature} />}
              actions={actionsFor(note)}
              title={<span className="font-mono">{number}</span>}
              titleText={note.number}
              footerLabel="Montant TTC"
              footerValue={formatCurrency(note.total)}
            >
              <p className="truncate font-medium" title={note.clientName}>{note.clientName || "—"}</p>
              <EntityCardLine icon={<Calendar />}>
                <span className="tabular-nums">{formatDate(note.date)}</span>
              </EntityCardLine>
              <EntityCardLine icon={<FileText />} title={`Facture ${invoiceNumber}`}>
                Facture <span className="font-mono">{invoiceNumber}</span>
                {invoiceInfo && <> · reste {formatCurrency(invoiceInfo.remainingAmount)}</>}
              </EntityCardLine>
            </EntityCard>
          ))}
        </EntityList>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Avoir</DataTableHeaderCell>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell>Date</DataTableHeaderCell>
              <DataTableHeaderCell className="max-[1150px]:hidden">Facture liée</DataTableHeaderCell>
              <DataTableHeaderCell>Statut</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Total TTC</DataTableHeaderCell>
              <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {rows.map(({ note, nature, number, invoiceNumber, invoiceInfo }) => (
              <DataTableRow key={note.id} data-entity-id={note.id}>
                <DataTableCell className="whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <EntityIcon size="sm" tone="orange"><RefreshCcw /></EntityIcon>
                    <span className="font-mono text-xs font-semibold text-foreground">{number}</span>
                  </div>
                </DataTableCell>
                <DataTableCell className="w-full max-w-[200px]">
                  <span className="block truncate" title={note.clientName}>{note.clientName || "—"}</span>
                  {note.reason && <span className="block truncate text-xs font-normal text-muted-foreground" title={displayCreditNoteReason(note.reason)}>{displayCreditNoteReason(note.reason)}</span>}
                </DataTableCell>
                <DateCell>{formatDate(note.date)}</DateCell>
                <DataTableCell className="whitespace-nowrap max-[1150px]:hidden">
                  <span className="block font-mono text-xs">{invoiceNumber}</span>
                  {invoiceInfo && (
                    <span className="block text-[11px] text-muted-foreground tabular-nums">
                      {invoiceInfo.remainingAmount === 0 ? "Plus rien à payer" : `Reste ${formatCurrency(invoiceInfo.remainingAmount)}`}
                    </span>
                  )}
                </DataTableCell>
                <DataTableCell className="whitespace-nowrap"><CreditNoteNatureBadge nature={nature} /></DataTableCell>
                <AmountCell amount={note.total} />
                <ActionsCell>{actionsFor(note)}</ActionsCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
      {sharingCreditNote && (
        <ShareDocumentModal
          open={!!sharingCreditNote}
          onOpenChange={(open) => !open && setSharingCreditNote(null)}
          document={sharingCreditNote}
          type="credit_note"
        />
      )}
    </>
  )
}
