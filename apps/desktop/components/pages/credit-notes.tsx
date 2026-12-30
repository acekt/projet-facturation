"use client"

import * as React from "react"
import { Ban, CircleCheck, Download, Files, HandCoins, Plus, Wallet } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { FilterCards, type FilterCardOption } from "@workspace/ui/components/filter-cards"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { SortSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { ActiveFilterTags, ListFilter, useYearGroup } from "@/components/features/common/ListFilter"
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer"
import { CreateCreditNoteModal } from "@/components/features/credit-notes/CreateCreditNoteModal"
import { CreditNoteRefundDialog } from "@/components/features/credit-notes/CreditNoteRefundDialog"
import { Permissions } from "@/lib/permissions"
import { CreditNoteDetailsDialog } from "@/components/features/credit-notes/CreditNoteDetailsDialog"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { CreditNotePreview } from "@/components/features/credit-notes/CreditNotePreview"
import { CreditNoteViews, type CreditNoteHandlers } from "@/components/features/credit-notes/CreditNoteViews"
import { useStore, type CreditNote } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { useDocumentFilters } from "@/lib/hooks/useDocumentFilters"
import { useListPage } from "@/lib/hooks/useListPage"
import { formatNumberOnly } from "@/lib/utils"
import { toUserMessage } from "@/lib/utils/action-error"
import { getCreditNoteRefundAmount, getTotalRefundDue } from "@/lib/utils/counters"
import { documentTitle } from "@/lib/utils/document-number"
import { downloadDocumentPdf } from "@/lib/utils/document-pdf"
import { buildCreditedInvoiceInfo, getEffectiveCreditNoteCategory } from "@/lib/utils/credit-note-status"
import { creditNotesHeadline } from "@/lib/utils/list-headlines"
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
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false)
  const openCreateModal = canCreate ? () => setIsCreateModalOpen(true) : undefined
  const filters = useDocumentFilters("credit-notes", { onCreate: openCreateModal })
  const { debouncedSearch, statusFilter, setStatusFilter, yearFilter, sortBy } = filters
  const view = viewFormat.creditNotes || "table"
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

  /** Avoirs de l'année choisie, chacun avec son état : les cartes et la liste lisent le même. */
  const yearNotes = React.useMemo(
    () =>
      creditNotes
        .filter((note) => !note.deletedAt && (yearFilter === "all" || String(note.date || note.createdAt || "").startsWith(yearFilter)))
        .map((note) => ({ note, category: getEffectiveCreditNoteCategory(note, getInvoiceStatusInfo(note.invoiceId)) })),
    [creditNotes, yearFilter, getInvoiceStatusInfo]
  )

  const filtered = React.useMemo(() => {
    const matching = yearNotes
      .filter(
        ({ note, category }) =>
          (statusFilter === "all" || category === statusFilter) &&
          matchesSearch(debouncedSearch, note.number, note.clientName, getInvoiceStatusInfo(note.invoiceId)?.invoiceNumber, note.reason)
      )
      .map(({ note }) => note)
    return sortDocumentsByOption(matching, sortBy)
  }, [yearNotes, debouncedSearch, statusFilter, sortBy, getInvoiceStatusInfo])

  const { bodyRef, visible, chosen, choose, previewRef, isPreviewShown, pagination } = useListPage(filtered, view, filters.resetKey)

  // Montants de toute l'activité, comme les alertes : un trop-perçu ancien reste à rendre.
  const amounts = React.useMemo(() => {
    const kept = creditNotes.filter((note) => !note.deletedAt && getEffectiveCreditNoteCategory(note, getInvoiceStatusInfo(note.invoiceId)) === "credit")
    return {
      toRefund: getTotalRefundDue(invoices, creditNotes),
      kept: kept.reduce((sum, note) => sum + getCreditNoteRefundAmount(note, invoices, creditNotes), 0),
    }
  }, [invoices, creditNotes, getInvoiceStatusInfo])

  const countOf = (category: string) => yearNotes.filter((entry) => entry.category === category).length
  const period = yearFilter === "all" ? "au total" : `en ${yearFilter}`
  const cancelledCount = countOf("cancelled")
  const cards: FilterCardOption[] = [
    { value: "all", label: "Tous", count: yearNotes.length, hint: period, icon: Files, tone: "nuit" },
    { value: "open", label: "À rembourser", count: countOf("open"), hint: amounts.toRefund > 0 ? formatNumberOnly(amounts.toRefund) : "rien à rendre", icon: HandCoins, tone: "ambre" },
    { value: "credit", label: "Crédits clients", count: countOf("credit"), hint: amounts.kept > 0 ? formatNumberOnly(amounts.kept) : "aucun gardé", icon: Wallet, tone: "violet" },
    { value: "applied", label: "Réglés", count: countOf("applied"), hint: "déduits ou remboursés", icon: CircleCheck, tone: "turquoise" },
    ...(cancelledCount > 0 || statusFilter === "cancelled"
      ? [{ value: "cancelled", label: "Annulés", count: cancelledCount, hint: period, icon: Ban, tone: "neutre" as const }]
      : []),
  ]
  const filterGroups = [useYearGroup(yearFilter, filters.setYearFilter)]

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

  if (!isDataLoaded) return <PageLoading label="Chargement des avoirs…" />

  const handlers: CreditNoteHandlers = {
    onViewDetails: setDetailsNote,
    onPreview: setPreviewNote,
    onDownloadPDF: handleDownloadPDF,
    onRefund: setNoteToRefund,
    canRefund,
  }
  const openNote = (note: CreditNote) => (isPreviewShown ? choose(note.id) : setDetailsNote(note))

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Avoirs"
        illustration="pieces"
        description={creditNotesHeadline({ total: creditNotes.filter((note) => !note.deletedAt).length, ...amounts })}
        actions={
          <>
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
              <Download /> Exporter
            </Button>
            {openCreateModal && (
              <Button onClick={openCreateModal}>
                <Plus /> Nouvel avoir
              </Button>
            )}
          </>
        }
      />

      <FilterCards label="État des avoirs" options={cards} value={statusFilter} onValueChange={setStatusFilter} />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Numéro, client ou motif"
            searchValue={filters.searchQuery}
            onSearchChange={filters.setSearchQuery}
            viewFormatKey="creditNotes"
            isFiltered={filters.isFiltered}
            onReset={filters.resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <SortSelect value={sortBy} onValueChange={filters.setSortBy} type="currency" />
          </ListToolbar>
        }
        pagination={{ ...pagination, itemLabel: ["avoir", "avoirs"] }}
        aside={
          view === "table" && chosen ? (
            <CreditNotePreview ref={previewRef} note={chosen} invoiceInfo={getInvoiceStatusInfo(chosen.invoiceId)} isDownloading={isDownloading} {...handlers} />
          ) : undefined
        }
      >
        <CreditNoteViews
          creditNotes={visible}
          viewFormat={view}
          isDownloading={isDownloading}
          getInvoiceStatusInfo={getInvoiceStatusInfo}
          isFiltered={filters.isFiltered}
          onResetFilters={filters.resetFilters}
          selectedId={isPreviewShown ? chosen?.id : undefined}
          onOpen={openNote}
          onCreate={openCreateModal}
          {...handlers}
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
          title={documentTitle("Avoir", previewNote.number)}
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
