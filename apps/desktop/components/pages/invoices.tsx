"use client"

import * as React from "react"
import { BadgeCheck, CalendarDays, ClockAlert, Download, Files, Pencil } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { FilterCards } from "@workspace/ui/components/filter-cards"
import { useStore, type Invoice, type CreditNote } from "@/lib/store"
import { formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment"
import { INVOICE_STATUS_FILTERS, matchesInvoiceStatus } from "@/lib/utils/document-status"
import { invoicesHeadline } from "@/lib/utils/list-headlines"
import { matchesSearch } from "@/lib/utils/text"
import { downloadDocumentPdf } from "@/lib/utils/document-pdf"
import { toast } from "sonner"
import { getInvoices, deleteInvoice } from "@/app/actions/invoice.actions"
import { getQuotes } from "@/app/actions/quote.actions"
import { getCreditNotes } from "@/app/actions/credit-note.actions"
import { createPayment, getPayments, deletePayment } from "@/app/actions/payment.actions"
import { toUserMessage } from "@/lib/utils/action-error"
import { Permissions } from "@/lib/permissions"
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer"
import { documentTitle } from "@/lib/utils/document-number"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { SortSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { ActiveFilterTags, ListFilter, useYearGroup, type ListFilterGroup } from "@/components/features/common/ListFilter"
import { InvoiceDeleteDialog } from "./invoices/InvoiceDeleteDialog"
import { InvoiceDetailsDialog } from "./invoices/InvoiceDetailsDialog"
import { PaymentDialog, type PaymentFormValues } from "./invoices/PaymentDialog"
import { InvoiceCancelDialog } from "./invoices/InvoiceCancelDialog"
import { InvoicePreview } from "./invoices/InvoicePreview"
import { InvoiceViews, type InvoiceHandlers } from "./invoices/InvoiceViews"
import { CreateCreditNoteModal } from "@/components/features/credit-notes/CreateCreditNoteModal"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { useDocumentFilters } from "@/lib/hooks/useDocumentFilters"
import { useListPage } from "@/lib/hooks/useListPage"
import { useShallow } from "zustand/react/shallow"

/** Filtres en cartes, du plus général au plus rare. Les autres états sont dans « Filtrer ». */
const CARD_FILTERS = ["all", "overdue", "upcoming", "PAID", "draft"]

interface InvoicesPageProps {
  onCreateInvoice: () => void
  onEditInvoice: (id: string) => void
}

export function InvoicesPage({ onCreateInvoice, onEditInvoice }: InvoicesPageProps) {
  const { invoices, setInvoices, setQuotes, setPayments, settings, creditNotes, setCreditNotes, user, viewFormat, isDataLoaded } = useStore(
    useShallow((s) => ({
      invoices: s.invoices, setInvoices: s.setInvoices, setQuotes: s.setQuotes, setPayments: s.setPayments,
      settings: s.settings, creditNotes: s.creditNotes, setCreditNotes: s.setCreditNotes,
      user: s.user, viewFormat: s.viewFormat, isDataLoaded: s.isDataLoaded,
    }))
  )

  const filters = useDocumentFilters("invoices")
  const { debouncedSearch, statusFilter, setStatusFilter, yearFilter, sortBy } = filters
  const view = viewFormat.invoices || "table"
  const [selectedInvoice, setSelectedInvoice] = React.useState<Invoice | null>(null)
  const [invoiceForDetails, setInvoiceForDetails] = React.useState<Invoice | null>(null)
  const [invoiceForCreditNote, setInvoiceForCreditNote] = React.useState<Invoice | null>(null)
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [previewCreditNote, setPreviewCreditNote] = React.useState<CreditNote | null>(null)

  const [paymentInvoice, setPaymentInvoice] = React.useState<Invoice | null>(null)
  const [invoiceToDeleteId, setInvoiceToDeleteId] = React.useState<string | null>(null)
  const [invoiceToCancel, setInvoiceToCancel] = React.useState<Invoice | null>(null)
  const [deleteAssociatedQuote, setDeleteAssociatedQuote] = React.useState(false)

  // ADR-0106 : une seule règle de statut (lib/utils/invoice-payment.ts) pour les filtres, les compteurs et les badges.
  // Un filtre annonçait « Payées » d'après le statut enregistré, alors que le badge suivait les montants.
  const summaries = React.useMemo(
    () => new Map(invoices.map((inv) => [inv.id, getInvoicePaymentSummary(inv, creditNotes)])),
    [invoices, creditNotes]
  )

  const yearFilteredInvoices = React.useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.deletedAt) return false
      return yearFilter === "all" || String(inv.date || "").startsWith(yearFilter)
    })
  }, [invoices, yearFilter])

  const matchesStatus = React.useCallback(
    (inv: Invoice, filter: string) => {
      const summary = summaries.get(inv.id)
      return summary !== undefined && matchesInvoiceStatus(summary, filter)
    },
    [summaries]
  )

  const statusOptions = React.useMemo(
    () =>
      INVOICE_STATUS_FILTERS.map((option) => {
        const matching = yearFilteredInvoices.filter((inv) => matchesStatus(inv, option.value))
        return { ...option, count: matching.length, remaining: matching.reduce((sum, inv) => sum + (summaries.get(inv.id)?.remaining ?? 0), 0) }
      }),
    [yearFilteredInvoices, matchesStatus, summaries]
  )

  // « UNPAID » vient d'anciens liens (notifications, assistant) : c'est le filtre « À encaisser ».
  const activeStatus = statusOptions.some((o) => o.value === statusFilter) ? statusFilter : statusFilter === "UNPAID" ? "unpaid_any" : "all"

  const filteredInvoices = React.useMemo(() => {
    const matching = yearFilteredInvoices.filter(
      (invoice) =>
        matchesSearch(debouncedSearch, invoice.number, invoice.clientName, invoice.subject, invoice.clientEmail) &&
        matchesStatus(invoice, activeStatus)
    )
    return sortDocumentsByOption(matching, sortBy)
  }, [yearFilteredInvoices, debouncedSearch, activeStatus, matchesStatus, sortBy])

  const { bodyRef, visible, chosen, choose, previewRef, isPreviewShown, pagination } = useListPage(filteredInvoices, view, filters.resetKey)

  const optionOf = (value: string) => statusOptions.find((option) => option.value === value)!
  const period = yearFilter === "all" ? "au total" : `en ${yearFilter}`
  const cards = CARD_FILTERS.map((value) => {
    const { label, count, remaining } = optionOf(value)
    const amount = remaining > 0 ? formatNumberOnly(remaining) : undefined
    switch (value) {
      case "overdue":
        return { value, label, count, hint: amount ?? "aucun retard", icon: ClockAlert, tone: "corail" as const }
      case "upcoming":
        return { value, label, count, hint: amount ?? "rien d'attendu", icon: CalendarDays, tone: "royal" as const }
      case "PAID":
        return { value, label, count, hint: period, icon: BadgeCheck, tone: "turquoise" as const }
      case "draft":
        return { value, label, count, hint: "à terminer", icon: Pencil, tone: "neutre" as const }
      default:
        return { value, label, count, hint: period, icon: Files, tone: "nuit" as const }
    }
  })
  const yearGroup = useYearGroup(yearFilter, filters.setYearFilter)
  const filterGroups: ListFilterGroup[] = [
    yearGroup,
    {
      label: "Autres états",
      value: activeStatus,
      neutral: "all",
      options: statusOptions.filter((option) => !CARD_FILTERS.includes(option.value)),
      onValueChange: setStatusFilter,
    },
  ]

  const todayIso = getLocalTodayIso()
  const headline = React.useMemo(() => {
    const live = invoices.filter((inv) => !inv.deletedAt)
    const of = (filter: string) => live.filter((inv) => matchesStatus(inv, filter))
    const upcoming = of("upcoming")
    const dues = upcoming.map((inv) => String(inv.dueDate || "").slice(0, 10)).filter(Boolean).sort()
    return invoicesHeadline({ total: live.length, overdue: of("overdue").length, upcoming: upcoming.length, lastDue: dues.at(-1) }, todayIso)
  }, [invoices, matchesStatus, todayIso])

  const handleDelete = async (id: string): Promise<boolean> => {
    try {
      const response = await deleteInvoice(id)
      if (!response.success) {
        // Mission 09, lot 4 (C9) : le message du serveur est affiché tel quel (codes techniques traduits).
        toast.error(toUserMessage(response.error, "La suppression du brouillon a échoué."))
        return false
      }
      toast.success("Brouillon supprimé")
      const updatedInvoices = await getInvoices()
      if (updatedInvoices.success && updatedInvoices.data) {
        setInvoices(updatedInvoices.data)
      }
      void useStore.getState().refreshStockData(true)
      useStore.getState().invalidateLedgerCache()
      return true
    } catch {
      toast.error("La suppression du brouillon a échoué.")
      return false
    }
  }

  const confirmCancelInvoice = async (): Promise<boolean> => {
    if (!invoiceToCancel) return true
    try {
      const response = await deleteInvoice(invoiceToCancel.id, deleteAssociatedQuote)
      if (!response.success) {
        toast.error(toUserMessage(response.error, "L'annulation de la facture a échoué."))
        return false
      }

      toast.success("Facture annulée, avoir émis")
      setDeleteAssociatedQuote(false)

      const updatedInvoices = await getInvoices()
      if (updatedInvoices.success && updatedInvoices.data) setInvoices(updatedInvoices.data)
      const updatedQuotes = await getQuotes()
      if (updatedQuotes.success && updatedQuotes.data) setQuotes(updatedQuotes.data)
      const updatedNotes = await getCreditNotes()
      if (updatedNotes.success && updatedNotes.data) setCreditNotes(updatedNotes.data)
      void useStore.getState().refreshStockData(true)
      useStore.getState().invalidateLedgerCache()
      return true
    } catch {
      toast.error("L'annulation de la facture a échoué.")
      return false
    }
  }

  const handleDownloadPDF = async (invoice: Invoice) => {
    if (window.electron?.exportPDF) {
      setSelectedInvoice(invoice)
      return
    }

    setIsDownloading(invoice.id)
    try {
      await downloadDocumentPdf({ type: "facture", document: invoice, settings })
    } finally {
      setIsDownloading(null)
    }
  }

  const handleRecordPayment = async (values: PaymentFormValues): Promise<boolean> => {
    if (!paymentInvoice) return false
    try {
      const response = await createPayment({
        invoiceId: paymentInvoice.id,
        amount: values.amount,
        paymentMethod: values.paymentMethod,
        date: values.date,
        reference: values.reference || undefined,
      })

      if (!response.success) {
        toast.error(toUserMessage(response.error, "L'enregistrement du règlement a échoué."))
        return false
      }

      toast.success("Règlement enregistré")
      const [updatedInvoices, updatedPayments] = await Promise.all([getInvoices(), getPayments()])
      if (updatedInvoices.success && updatedInvoices.data) setInvoices(updatedInvoices.data)
      if (updatedPayments.success && updatedPayments.data) setPayments(updatedPayments.data)
      useStore.getState().invalidateLedgerCache()
      return true
    } catch {
      toast.error("L'enregistrement du règlement a échoué.")
      return false
    }
  }

  // Mission 09, lot 4 (C5) : annulation d'un paiement enregistré par erreur (administrateur, motif obligatoire).
  const handleCancelPayment = async (paymentId: string, reason: string): Promise<boolean> => {
    const response = await deletePayment(paymentId, reason)
    if (!response.success) {
      toast.error(toUserMessage(response.error, "L'annulation du règlement a échoué."))
      return false
    }
    toast.success("Règlement annulé. La facture, le livre des comptes et le journal d'audit sont à jour.")
    const updatedInvoices = await getInvoices()
    if (updatedInvoices.success && updatedInvoices.data) {
      setInvoices(updatedInvoices.data)
      setInvoiceForDetails((current) => (current ? updatedInvoices.data!.find((i) => i.id === current.id) ?? null : null))
    }
    const updatedPayments = await getPayments()
    if (updatedPayments.success && updatedPayments.data) setPayments(updatedPayments.data)
    useStore.getState().invalidateLedgerCache()
    return true
  }

  if (!isDataLoaded) return <PageLoading label="Chargement des factures…" />

  const handlers: InvoiceHandlers = {
    onViewDetails: setInvoiceForDetails,
    onPreview: setSelectedInvoice,
    onDownloadPDF: handleDownloadPDF,
    onEdit: onEditInvoice,
    onRecordPayment: setPaymentInvoice,
    onEmitCreditNote: setInvoiceForCreditNote,
    onCancel: (inv) => { setInvoiceToCancel(inv); setDeleteAssociatedQuote(false) },
    onDelete: setInvoiceToDeleteId,
  }
  const openInvoice = (invoice: Invoice) => (isPreviewShown ? choose(invoice.id) : setInvoiceForDetails(invoice))

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Factures"
        illustration="facture"
        description={headline}
        actions={
          <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
            <Download /> Exporter
          </Button>
        }
      />

      <FilterCards label="État des factures" options={cards} value={activeStatus} onValueChange={setStatusFilter} />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Numéro, client ou objet"
            searchValue={filters.searchQuery}
            onSearchChange={filters.setSearchQuery}
            viewFormatKey="invoices"
            isFiltered={filters.isFiltered}
            onReset={filters.resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <SortSelect value={sortBy} onValueChange={filters.setSortBy} type="currency" />
          </ListToolbar>
        }
        pagination={{ ...pagination, itemLabel: ["facture", "factures"] }}
        aside={
          view === "table" && chosen ? (
            <InvoicePreview ref={previewRef} invoice={chosen} creditNotes={creditNotes} user={user} isDownloading={isDownloading} {...handlers} />
          ) : undefined
        }
      >
        <InvoiceViews
          invoices={visible}
          creditNotes={creditNotes}
          viewFormat={view}
          user={user}
          searchQuery={filters.searchQuery}
          isFiltered={filters.isFiltered}
          onResetFilters={filters.resetFilters}
          isDownloading={isDownloading}
          selectedId={isPreviewShown ? chosen?.id : undefined}
          onOpen={openInvoice}
          onCreateInvoice={onCreateInvoice}
          {...handlers}
        />
      </ListPanel>

      <InvoiceDetailsDialog
        isOpen={Boolean(invoiceForDetails)}
        onOpenChange={(open) => !open && setInvoiceForDetails(null)}
        invoice={invoiceForDetails}
        creditNotes={creditNotes}
        onCancelPayment={Permissions.cancelPayment(user?.role) ? handleCancelPayment : undefined}
        onOpenPreview={(inv) => {
          setInvoiceForDetails(null)
          setSelectedInvoice(inv)
        }}
        onRecordPayment={Permissions.recordPayment(user?.role) ? (inv) => {
          setInvoiceForDetails(null)
          setPaymentInvoice(inv)
        } : undefined}
      />

      {selectedInvoice && (
        <FullScreenDocumentViewer
          data={selectedInvoice}
          type="facture"
          title={documentTitle("Facture", selectedInvoice.number)}
          onClose={() => setSelectedInvoice(null)}
        />
      )}

      <CreateCreditNoteModal
        open={Boolean(invoiceForCreditNote)}
        onOpenChange={(open) => !open && setInvoiceForCreditNote(null)}
        initialInvoice={invoiceForCreditNote}
        invoices={invoices}
        creditNotes={creditNotes || []}
        onPreview={(cn) => setPreviewCreditNote(cn)}
      />

      {previewCreditNote && (
        <FullScreenDocumentViewer
          data={previewCreditNote}
          type="avoir"
          title={documentTitle("Avoir", previewCreditNote.number)}
          onClose={() => setPreviewCreditNote(null)}
        />
      )}

      <PaymentDialog
        isOpen={paymentInvoice !== null}
        onOpenChange={(open) => !open && setPaymentInvoice(null)}
        invoice={paymentInvoice}
        creditNotes={creditNotes}
        onSubmit={handleRecordPayment}
      />

      <InvoiceDeleteDialog
        invoiceId={invoiceToDeleteId}
        onOpenChange={(open) => !open && setInvoiceToDeleteId(null)}
        onConfirm={handleDelete}
      />

      <InvoiceCancelDialog
        invoice={invoiceToCancel}
        onOpenChange={(open) => !open && setInvoiceToCancel(null)}
        deleteAssociatedQuote={deleteAssociatedQuote}
        onDeleteAssociatedQuoteChange={setDeleteAssociatedQuote}
        onConfirm={confirmCancelInvoice}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="invoices"
        initialStatus={activeStatus}
        initialPeriod={yearFilter === "all" ? "all" : `year:${yearFilter}`}
      />
    </div>
  )
}
