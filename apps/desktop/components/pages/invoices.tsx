"use client"

import * as React from "react"
import { Plus, DownloadCloud } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { useStore, type Invoice, type CreditNote } from "@/lib/store"
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment"
import { INVOICE_STATUS_FILTERS, matchesInvoiceStatus } from "@/lib/utils/document-status"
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
import { PageHeader } from "@/components/features/common/PageHeader"
import { sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { ListPanel } from "@/components/features/common/ListPanel"
import { InvoiceFilterBar } from "./invoices/InvoiceFilterBar"
import { InvoiceDeleteDialog } from "./invoices/InvoiceDeleteDialog"
import { InvoiceDetailsDialog } from "./invoices/InvoiceDetailsDialog"
import { PaymentDialog, type PaymentFormValues } from "./invoices/PaymentDialog"
import { InvoiceCancelDialog } from "./invoices/InvoiceCancelDialog"
import { InvoiceViews } from "./invoices/InvoiceViews"
import { CreateCreditNoteModal } from "@/components/features/credit-notes/CreateCreditNoteModal"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useShallow } from "zustand/react/shallow"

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

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [yearFilter, setYearFilter] = React.useState<string>("all")
  const [sortBy, setSortBy] = React.useState<string>("recent")
  const [currentPage, setCurrentPage] = React.useState(1)
  const itemsPerPage = 9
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

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setStatusFilter("all")
    setYearFilter("all")
  }, [])
  useCommandFilter("invoices", { setSearchQuery, setStatusFilter, resetFilters })
  // Ce que vise le champ de recherche tout de suite (et non 200 ms plus tard) : évite d'annoncer une liste vide à tort.
  const isFiltered = searchQuery.trim() !== "" || statusFilter !== "all" || yearFilter !== "all"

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
      INVOICE_STATUS_FILTERS.map((option) => ({
        ...option,
        count: yearFilteredInvoices.filter((inv) => matchesStatus(inv, option.value)).length,
      })),
    [yearFilteredInvoices, matchesStatus]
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

  const totalPages = Math.ceil(filteredInvoices.length / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedInvoices = filteredInvoices.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  )

  React.useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages])

  React.useEffect(() => {
    setCurrentPage(1)
  }, [debouncedSearch, statusFilter, yearFilter, sortBy])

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

  if (!isDataLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground font-medium">Chargement des factures...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Factures"
          description="Gérez vos factures et suivez vos règlements"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIsExportModalOpen(true)}
                className="gap-2 hidden sm:flex cursor-pointer"
              >
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {Permissions.createInvoice(user?.role) && (
                <Button
                  className="gap-2 cursor-pointer"
                  onClick={() => onCreateInvoice()}
                >
                  <Plus className="w-4 h-4" />
                  Nouvelle facture
                </Button>
              )}
            </>
          }
        />
      </div>

      <ListPanel
        toolbar={
          <InvoiceFilterBar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            statusFilter={activeStatus}
            onStatusFilterChange={setStatusFilter}
            statusOptions={statusOptions}
            yearFilter={yearFilter}
            onYearFilterChange={setYearFilter}
            sortBy={sortBy}
            onSortChange={setSortBy}
            isFiltered={isFiltered}
            onReset={resetFilters}
          />
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filteredInvoices.length,
          itemLabel: ["facture", "factures"],
        }}
      >
        <InvoiceViews
          invoices={paginatedInvoices}
          creditNotes={creditNotes}
          viewFormat={viewFormat.invoices || "table"}
          user={user}
          searchQuery={searchQuery}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          isDownloading={isDownloading}
          onViewDetails={(inv) => setInvoiceForDetails(inv)}
          onPreview={(inv) => setSelectedInvoice(inv)}
          onDownloadPDF={handleDownloadPDF}
          onEdit={(id) => onEditInvoice(id)}
          onRecordPayment={(inv) => setPaymentInvoice(inv)}
          onEmitCreditNote={(inv) => setInvoiceForCreditNote(inv)}
          onCancel={(inv) => { setInvoiceToCancel(inv); setDeleteAssociatedQuote(false); }}
          onDelete={(id) => setInvoiceToDeleteId(id)}
          onCreateInvoice={onCreateInvoice}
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
          title={`Facture N° ${selectedInvoice.number}`}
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
          title={`Avoir N° ${previewCreditNote.number}`}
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
