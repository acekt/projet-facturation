"use client"

import * as React from "react"
import { DownloadCloud, Plus } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SortSelect, YearSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer"
import { CreateCreditNoteModal } from "@/components/features/credit-notes/CreateCreditNoteModal"
import { CreditNoteRefundDialog } from "@/components/features/credit-notes/CreditNoteRefundDialog"
import { Permissions } from "@/lib/permissions"
import { CreditNoteDetailsDialog } from "@/components/features/credit-notes/CreditNoteDetailsDialog"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import {
  CreditNoteViews,
  getEffectiveCreditNoteCategory,
  type InvoiceStatusInfo,
} from "@/components/features/credit-notes/CreditNoteViews"
import { useStore, type CreditNote } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useCommandFilter } from "@/lib/command-navigation"
import { toUserMessage } from "@/lib/utils/action-error"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { downloadDocumentPdf } from "@/lib/utils/document-pdf"
import { buildCreditedInvoiceInfo } from "@/lib/utils/credit-note-status"
import { matchesSearch } from "@/lib/utils/text"
import { getCreditNotes, refundCreditNoteAction } from "@/app/actions/credit-note.actions"
import { toast } from "sonner"

export function CreditNotesPage() {
  const {
    creditNotes,
    setCreditNotes,
    invoices,
    settings,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      creditNotes: state.creditNotes,
      setCreditNotes: state.setCreditNotes,
      invoices: state.invoices,
      settings: state.settings,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const canCreate = Permissions.issueCreditNote(user?.role, true)
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false)
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [yearFilter, setYearFilter] = React.useState<string>("all")
  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setStatusFilter("all")
    setYearFilter("all")
  }, [])
  useCommandFilter("credit-notes", {
    setSearchQuery,
    setStatusFilter,
    resetFilters,
    onCreate: () => canCreate && setIsCreateModalOpen(true),
  })
  const isFiltered = searchQuery.trim() !== "" || statusFilter !== "all" || yearFilter !== "all"
  const [sortBy, setSortBy] = React.useState<string>("recent")
  const [currentPage, setCurrentPage] = React.useState(1)
  const itemsPerPage = 9
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null)
  const [previewNote, setPreviewNote] = React.useState<CreditNote | null>(null)
  const [detailsNote, setDetailsNote] = React.useState<CreditNote | null>(null)
  const [noteToRefund, setNoteToRefund] = React.useState<CreditNote | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  // Lot L4 (ADR-0100) : comme le serveur (createCreditNote), l'opérateur n'émet d'avoir que sur ses propres factures.
  const creditableInvoices = React.useMemo(
    () => invoices.filter((inv) => Permissions.issueCreditNote(user?.role, inv.created_by === user?.id)),
    [invoices, user?.role, user?.id]
  )
  const canRefundRole = Permissions.refundCreditNote(user?.role)

  // Même calcul que la page Factures. Il est fait une fois par facture liée, pas à chaque ligne et à chaque filtre.
  const invoiceInfoById = React.useMemo(() => buildCreditedInvoiceInfo(invoices, creditNotes), [invoices, creditNotes])
  const getInvoiceStatusInfo = React.useCallback((invoiceId: string) => invoiceInfoById.get(invoiceId) ?? null, [invoiceInfoById])

  // Mission 09, lot 1 (C2) : « Rembourser » n'est proposé qu'à l'administrateur, et seulement si le client a
  // réellement payé plus que le montant net de la facture. Le serveur refait le calcul (remboursements déjà
  // faits compris) et reste seul juge du montant.
  const canRefund = React.useCallback(
    (note: CreditNote): boolean => {
      if (!canRefundRole) return false
      const info = getInvoiceStatusInfo(note.invoiceId)
      if (!info) return false
      return info.paidAmount + (info.creditedAmount ?? 0) - info.total > 0
    },
    [canRefundRole, getInvoiceStatusInfo]
  )

  const counts = React.useMemo(() => {
    let open = 0, credit = 0, applied = 0, cancelled = 0
    for (const note of creditNotes) {
      if (note.deletedAt) continue
      const noteYear = String(note.date || note.createdAt || "").slice(0, 4)
      if (yearFilter !== "all" && noteYear !== yearFilter) continue
      const invInfo = getInvoiceStatusInfo(note.invoiceId)
      const cat = getEffectiveCreditNoteCategory(note, invInfo)
      if (cat === "applied") applied++
      else if (cat === "cancelled") cancelled++
      else if (cat === "credit") credit++
      else open++
    }
    return { total: open + credit + applied + cancelled, open, credit, applied, cancelled }
  }, [creditNotes, getInvoiceStatusInfo, yearFilter])

  const statusOptions = [
    { value: "all", label: "Tous", count: counts.total },
    { value: "open", label: "À rembourser", count: counts.open },
    { value: "credit", label: "Crédits clients", count: counts.credit },
    { value: "applied", label: "Déduits ou remboursés", count: counts.applied },
    ...(counts.cancelled > 0 || statusFilter === "cancelled" ? [{ value: "cancelled", label: "Annulés", count: counts.cancelled }] : []),
  ]

  const filtered = React.useMemo(() => {
    const result = creditNotes
      .filter((note) => {
        if (note.deletedAt) return false
        const noteYear = String(note.date || note.createdAt || "").slice(0, 4)
        if (yearFilter !== "all" && noteYear !== yearFilter) return false
        const invInfo = getInvoiceStatusInfo(note.invoiceId)
        if (!matchesSearch(debouncedSearch, note.number, note.clientName, invInfo?.invoiceNumber, note.reason)) return false
        if (statusFilter === "all") return true
        const cat = getEffectiveCreditNoteCategory(note, invInfo)
        return cat === statusFilter
      })
    return sortDocumentsByOption(result, sortBy)
  }, [creditNotes, debouncedSearch, statusFilter, yearFilter, sortBy, getInvoiceStatusInfo])

  const totalPages = Math.ceil(filtered.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginated = filtered.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  )

  React.useEffect(() => {
    setCurrentPage(1)
  }, [debouncedSearch, statusFilter, yearFilter, sortBy])

  const handleDownloadPDF = async (note: CreditNote) => {
    // Dans l'application installée, le PDF vient de l'aperçu A4, comme pour une facture ou un devis.
    if (window.electron?.exportPDF) {
      setPreviewNote(note)
      return
    }

    setIsDownloading(note.id)
    try {
      await downloadDocumentPdf({
        type: "avoir",
        document: note,
        settings,
      })
    } finally {
      setIsDownloading(null)
    }
  }

  const handleRefund = async (note: CreditNote, paymentMethod: string): Promise<boolean> => {
    try {
      const res = await refundCreditNoteAction(note.id, paymentMethod)
      if (!res.success || !res.data) {
        toast.error(toUserMessage(res.error, "Le remboursement de l'avoir a échoué."))
        return false
      }
      const refreshed = await getCreditNotes()
      if (refreshed.success && refreshed.data) setCreditNotes(refreshed.data)
      useStore.getState().invalidateLedgerCache()
      toast.success(`Avoir ${note.number} remboursé. La sortie est inscrite dans le livre des comptes.`)
      return true
    } catch {
      toast.error("Le remboursement de l'avoir a échoué.")
      return false
    }
  }

  if (!isDataLoaded) {
    return (
      <div className="flex flex-col items-center justify-center py-20 min-h-[400px]" role="status">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mb-4"></div>
        <p className="text-muted-foreground font-medium">Chargement des avoirs…</p>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Avoirs"
          description="Annulez ou rectifiez une facture émise, et remboursez les trop-perçus"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIsExportModalOpen(true)}
                className="gap-2 hidden sm:flex cursor-pointer"
              >
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {canCreate && (
                <Button
                  className="gap-2 cursor-pointer"
                  onClick={() => setIsCreateModalOpen(true)}
                >
                  <Plus className="w-4 h-4" />
                  Nouvel avoir
                </Button>
              )}
            </>
          }
        />
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (numéro, client, facture, motif)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            viewFormatKey="creditNotes"
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par statut"
              value={statusOptions.some((o) => o.value === statusFilter) ? statusFilter : "all"}
              onValueChange={setStatusFilter}
              options={statusOptions}
              className="w-[215px]"
            />
            <YearSelect value={yearFilter} onValueChange={setYearFilter} />
            <SortSelect value={sortBy} onValueChange={setSortBy} type="currency" />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filtered.length,
          itemLabel: ["avoir", "avoirs"],
        }}
      >
        <CreditNoteViews
          creditNotes={paginated}
          viewFormat={viewFormat.creditNotes || "table"}
          isDownloading={isDownloading}
          getInvoiceStatusInfo={getInvoiceStatusInfo}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          onCreate={canCreate ? () => setIsCreateModalOpen(true) : undefined}
          onViewDetails={setDetailsNote}
          onPreview={setPreviewNote}
          onDownloadPDF={handleDownloadPDF}
          onRefund={setNoteToRefund}
          canRefund={canRefund}
        />
      </ListPanel>

      <CreditNoteRefundDialog
        creditNote={noteToRefund}
        onOpenChange={(open) => !open && setNoteToRefund(null)}
        onConfirm={handleRefund}
      />

      <CreditNoteDetailsDialog
        isOpen={Boolean(detailsNote)}
        onOpenChange={(open) => !open && setDetailsNote(null)}
        creditNote={detailsNote}
        invoice={detailsNote ? invoices.find((i) => i.id === detailsNote.invoiceId) : null}
        invoiceStatusInfo={detailsNote ? getInvoiceStatusInfo(detailsNote.invoiceId) : null}
        onOpenPreview={(note) => {
          setDetailsNote(null)
          setPreviewNote(note)
        }}
        onDownloadPDF={handleDownloadPDF}
      />

      {previewNote && (
        <FullScreenDocumentViewer
          data={previewNote}
          type="avoir"
          title={`Avoir N° ${displayDocumentNumber(previewNote.number)}`}
          onClose={() => setPreviewNote(null)}
        />
      )}

      <CreateCreditNoteModal
        open={isCreateModalOpen}
        onOpenChange={setIsCreateModalOpen}
        invoices={creditableInvoices}
        creditNotes={creditNotes}
        onPreview={(cn) => setPreviewNote(cn)}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="credit-notes"
        initialStatus={statusFilter}
        initialPeriod={yearFilter === "all" ? "all" : `year:${yearFilter}`}
      />
    </div>
  )
}
