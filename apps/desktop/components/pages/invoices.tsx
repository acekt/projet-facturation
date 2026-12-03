"use client"

import * as React from "react"
import { Plus, DownloadCloud } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { useStore, type Invoice, type CreditNote } from "@/lib/store"
import { formatCurrency, getLocalTodayIso } from "@/lib/utils"
import { isInvoicePendingPayment } from "@/lib/utils/counters"
import { toast } from "sonner"
import { exportInvoicesToExcel } from "@/lib/services/ExportService"
import { getInvoices, deleteInvoice } from "@/app/actions/invoice.actions"
import { getQuotes } from "@/app/actions/quote.actions"
import { getCreditNotes } from "@/app/actions/credit-note.actions"
import { createPayment, getPayments, deletePayment } from "@/app/actions/payment.actions"
import { toUserMessage } from "@/lib/utils/action-error"
import { Permissions } from "@/lib/permissions"
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { PageHeader } from "@/components/features/common/PageHeader"
import { sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { InvoiceFilterBar } from "./invoices/InvoiceFilterBar"
import { InvoiceDetailsDialog } from "./invoices/InvoiceDetailsDialog"
import { PaymentDialog } from "./invoices/PaymentDialog"
import { InvoiceDeleteDialog } from "./invoices/InvoiceDeleteDialog"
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
  useCommandFilter("invoices", setSearchQuery, setStatusFilter)
  const [currentPage, setCurrentPage] = React.useState(1)
  const currentFormat = viewFormat.invoices || "table"
  const itemsPerPage = 9
  const [selectedInvoice, setSelectedInvoice] = React.useState<Invoice | null>(null)
  const [invoiceForDetails, setInvoiceForDetails] = React.useState<Invoice | null>(null)
  const [invoiceForCreditNote, setInvoiceForCreditNote] = React.useState<Invoice | null>(null)
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [previewCreditNote, setPreviewCreditNote] = React.useState<CreditNote | null>(null)

  const [paymentDialogOpen, setPaymentDialogOpen] = React.useState(false)
  const [paymentInvoice, setPaymentInvoice] = React.useState<Invoice | null>(null)
  const [paymentMethod, setPaymentMethod] = React.useState("Espèces")
  const [paymentAmount, setPaymentAmount] = React.useState(""), [paymentType, setPaymentType] = React.useState("full")
  const [paymentDate, setPaymentDate] = React.useState(getLocalTodayIso())
  const [paymentReference, setPaymentReference] = React.useState(""), [isRecordingPayment, setIsRecordingPayment] = React.useState(false)
  const [invoiceToDeleteId, setInvoiceToDeleteId] = React.useState<string | null>(null)
  const [invoiceToCancel, setInvoiceToCancel] = React.useState<Invoice | null>(null)
  const [deleteAssociatedQuote, setDeleteAssociatedQuote] = React.useState(false)
  const [isDeleting, setIsDeleting] = React.useState(false), [isCancelling, setIsCancelling] = React.useState(false)

  const isInvoiceOverdue = React.useCallback((inv: Invoice) => {
    if (inv.deletedAt) return false
    const st = (inv.status || "").toUpperCase()
    if (["DRAFT", "BROUILLON", "CANCELLED", "ANNULEE", "PAID", "PAYEE"].includes(st)) return false
    if (!isInvoicePendingPayment(inv, creditNotes)) return false
    if (st === "OVERDUE") return true
    const todayStr = getLocalTodayIso()
    return Boolean(inv.dueDate && inv.dueDate < todayStr)
  }, [creditNotes])

  const yearFilteredInvoices = React.useMemo(() => {
    return invoices.filter((inv) => {
      if (inv.deletedAt) return false
      if (yearFilter === "all") return true
      return (inv.date && inv.date.startsWith(yearFilter)) || (inv.number && inv.number.endsWith(`/${yearFilter}`))
    })
  }, [invoices, yearFilter])

  const invoiceCounts = React.useMemo(() => {
    let draft = 0, unpaid = 0, paid = 0, overdue = 0, cancelled = 0
    for (const inv of yearFilteredInvoices) {
      const st = (inv.status || "").toUpperCase()
      if (st === "DRAFT" || st === "BROUILLON") draft++
      else if (st === "CANCELLED" || st === "ANNULEE") cancelled++
      else if (st === "PAID" || st === "PAYEE") paid++
      else {
        if (isInvoiceOverdue(inv)) overdue++
        if (isInvoicePendingPayment(inv, creditNotes)) unpaid++
      }
    }
    return { draft, unpaid, paid, overdue, cancelled }
  }, [yearFilteredInvoices, creditNotes, isInvoiceOverdue])

  const filteredInvoices = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase()
    const matching = yearFilteredInvoices.filter((invoice) => {
      const matchesSearch =
        (invoice.number || "").toLowerCase().includes(q) ||
        (invoice.clientName || "").toLowerCase().includes(q) ||
        (invoice.clientEmail || "").toLowerCase().includes(q)
      if (!matchesSearch) return false
      if (statusFilter === "all") return true
      const st = (invoice.status || "").toUpperCase()
      if (statusFilter === "draft") {
        return st === "DRAFT" || st === "BROUILLON"
      }
      if (statusFilter === "unpaid_any") {
        return isInvoicePendingPayment(invoice, creditNotes)
      }
      if (statusFilter === "PAID") {
        return st === "PAID" || st === "PAYEE"
      }
      if (statusFilter === "overdue") {
        return isInvoiceOverdue(invoice)
      }
      if (statusFilter === "cancelled") {
        return st === "CANCELLED" || st === "ANNULEE"
      }
      return invoice.status === statusFilter
    })
    return sortDocumentsByOption(matching, sortBy)
  }, [yearFilteredInvoices, debouncedSearch, statusFilter, creditNotes, isInvoiceOverdue, sortBy])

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
  }, [searchQuery, statusFilter, yearFilter])

  const handleDelete = async (id: string) => {
    if (isDeleting) return
    setIsDeleting(true)
    try {
      const response = await deleteInvoice(id)
      if (!response.success) {
        // Mission 09, lot 4 (C9) : le message du serveur est affiché tel quel (codes techniques traduits).
        toast.error(toUserMessage(response.error, "La suppression du brouillon a échoué."))
        return
      }
      toast.success("Facture supprimée")
      const updatedInvoices = await getInvoices()
      if (updatedInvoices.success && updatedInvoices.data) {
        setInvoices(updatedInvoices.data)
      }
      void useStore.getState().refreshStockData(true)
      useStore.getState().invalidateLedgerCache()
    } catch {
      toast.error("Erreur lors de la suppression")
    } finally {
      setInvoiceToDeleteId(null)
      setIsDeleting(false)
    }
  }

  const confirmCancelInvoice = async () => {
    if (!invoiceToCancel || isCancelling) return
    setIsCancelling(true)
    try {
      const response = await deleteInvoice(invoiceToCancel.id, deleteAssociatedQuote)
      if (!response.success) {
        toast.error(toUserMessage(response.error, "L'annulation de la facture a échoué."))
        return
      }

      toast.success("Facture annulée avec succès")
      setDeleteAssociatedQuote(false)

      const updatedInvoices = await getInvoices()
      if (updatedInvoices.success && updatedInvoices.data) setInvoices(updatedInvoices.data)
      const updatedQuotes = await getQuotes()
      if (updatedQuotes.success && updatedQuotes.data) setQuotes(updatedQuotes.data)
      const updatedNotes = await getCreditNotes()
      if (updatedNotes.success && updatedNotes.data) setCreditNotes(updatedNotes.data)
      void useStore.getState().refreshStockData(true)
      useStore.getState().invalidateLedgerCache()
    } catch {
      toast.error("Erreur lors de l'annulation de la facture")
    } finally {
      setInvoiceToCancel(null)
      setIsCancelling(false)
    }
  }

  const getInvoiceNetRemaining = React.useCallback((inv: Invoice | null) => {
    if (!inv) return 0
    const paid = inv.payments?.reduce((s, p) => s + p.amount, 0) || 0
    const credited = creditNotes.filter((c) => c.invoiceId === inv.id && !c.deletedAt).reduce((s, c) => s + c.total, 0)
    return Math.max(0, inv.total - paid - credited)
  }, [creditNotes])

  const handleOpenPayment = (invoice: Invoice) => {
    setPaymentInvoice(invoice)
    setPaymentAmount(getInvoiceNetRemaining(invoice).toString())
    setPaymentType("full")
    setPaymentMethod("Espèces")
    setPaymentDate(getLocalTodayIso())
    setPaymentReference("")
    setPaymentDialogOpen(true)
  }

  const handleDownloadPDF = async (invoice: Invoice) => {
    if (window.electron?.exportPDF) {
      setSelectedInvoice(invoice)
      return
    }

    const toastId = toast.loading("Génération du PDF...")
    try {
      setIsDownloading(invoice.id)
      const { pdf } = await import("@react-pdf/renderer")
      const { PDFDocument } = await import("@/components/pdf-document")
      const blob = await pdf(<PDFDocument document={invoice} type="facture" settings={settings} />).toBlob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `FACTURE_${invoice.number}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)
      toast.success("Téléchargement démarré", { id: toastId })
    } catch (error) {
      console.error("PDF Error:", error)
      toast.error("Erreur lors de la génération du PDF", { id: toastId })
    } finally {
      setIsDownloading(null)
    }
  }

  const confirmPayment = async () => {
    if (!paymentInvoice || isRecordingPayment) return
    const remaining = getInvoiceNetRemaining(paymentInvoice)
    const amount = parseFloat(paymentAmount)
    if (amount <= 0) return void toast.error("Le montant doit être supérieur à 0")
    if (amount > remaining) return void toast.error(`Le montant ne peut pas dépasser le reste à payer (${formatCurrency(remaining)})`)

    setIsRecordingPayment(true)
    try {
      const response = await createPayment({
        invoiceId: paymentInvoice.id,
        amount: Math.round(amount),
        paymentMethod,
        date: paymentDate || getLocalTodayIso(),
        reference: paymentReference?.trim() || undefined,
      })

      if (!response.success) {
        toast.error(toUserMessage(response.error, "L'enregistrement du paiement a échoué."))
        return
      }

      toast.success("Paiement enregistré")
      const updatedInvoices = await getInvoices()
      if (updatedInvoices.success && updatedInvoices.data) setInvoices(updatedInvoices.data)
      const updatedPayments = await getPayments()
      if (updatedPayments.success && updatedPayments.data) setPayments(updatedPayments.data)
      useStore.getState().invalidateLedgerCache()

      setPaymentDialogOpen(false)
      setPaymentInvoice(null)
    } catch {
      toast.error("Erreur lors de l'enregistrement")
    } finally {
      setIsRecordingPayment(false)
    }
  }

  // Mission 09, lot 4 (C5) : annulation d'un paiement enregistré par erreur (administrateur, motif obligatoire).
  const handleCancelPayment = async (paymentId: string, reason: string): Promise<boolean> => {
    const response = await deletePayment(paymentId, reason)
    if (!response.success) {
      toast.error(toUserMessage(response.error, "L'annulation du paiement a échoué."))
      return false
    }
    toast.success("Paiement annulé. La facture, le livre des comptes et le journal d'audit sont à jour.")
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
          description="Gérez vos factures et suivez vos paiements"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIsExportModalOpen(true)}
                className="gap-2 hidden sm:flex cursor-pointer"
              >
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {(user?.role === "user" || user?.role === "admin") && (
                <Button
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm cursor-pointer"
                  onClick={() => onCreateInvoice()}
                >
                  <Plus className="w-4 h-4" />
                  Nouvelle Facture
                </Button>
              )}
            </>
          }
        />
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <InvoiceFilterBar
              searchQuery={searchQuery}
              onSearchChange={(val) => {
                setSearchQuery(val)
                setCurrentPage(1)
              }}
              statusFilter={statusFilter}
              onStatusFilterChange={(val) => {
                setStatusFilter(val)
                setCurrentPage(1)
              }}
              yearFilter={yearFilter}
              onYearFilterChange={(val) => {
                setYearFilter(val)
                setCurrentPage(1)
              }}
              sortBy={sortBy}
              onSortChange={(val) => {
                setSortBy(val)
                setCurrentPage(1)
              }}
              filteredCount={filteredInvoices.length}
              totalCount={yearFilteredInvoices.length}
              draftCount={invoiceCounts.draft}
              unpaidCount={invoiceCounts.unpaid}
              paidCount={invoiceCounts.paid}
              overdueCount={invoiceCounts.overdue}
              cancelledCount={invoiceCounts.cancelled}
            />
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <InvoiceViews
              invoices={paginatedInvoices}
              creditNotes={creditNotes}
              viewFormat={viewFormat.invoices || "table"}
              user={user}
              searchQuery={searchQuery}
              isDownloading={isDownloading}
              onViewDetails={(inv) => setInvoiceForDetails(inv)}
              onPreview={(inv) => setSelectedInvoice(inv)}
              onDownloadPDF={handleDownloadPDF}
              onEdit={(id) => onEditInvoice(id)}
              onRecordPayment={handleOpenPayment}
              onEmitCreditNote={(inv) => setInvoiceForCreditNote(inv)}
              onCancel={(inv) => { setInvoiceToCancel(inv); setDeleteAssociatedQuote(false); }}
              onDelete={(id) => setInvoiceToDeleteId(id)}
              onCreateInvoice={onCreateInvoice}
            />
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 shrink-0 flex items-center justify-between">
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        </div>
      </div>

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
        onRecordPayment={(inv) => {
          setInvoiceForDetails(null)
          handleOpenPayment(inv)
        }}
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
        isOpen={paymentDialogOpen}
        onOpenChange={setPaymentDialogOpen}
        invoice={paymentInvoice}
        totalCredited={paymentInvoice ? creditNotes.filter((c) => c.invoiceId === paymentInvoice.id && !c.deletedAt).reduce((s, c) => s + c.total, 0) : 0}
        paymentType={paymentType}
        onPaymentTypeChange={(val) => {
          setPaymentType(val)
          if (val === "full" && paymentInvoice) setPaymentAmount(getInvoiceNetRemaining(paymentInvoice).toString())
        }}
        paymentAmount={paymentAmount}
        onPaymentAmountChange={(val) => {
          const v = parseFloat(val) || 0
          if (!paymentInvoice || v <= getInvoiceNetRemaining(paymentInvoice)) setPaymentAmount(val)
        }}
        paymentMethod={paymentMethod}
        onPaymentMethodChange={setPaymentMethod}
        paymentDate={paymentDate}
        onPaymentDateChange={setPaymentDate}
        paymentReference={paymentReference}
        onPaymentReferenceChange={setPaymentReference}
        onConfirm={confirmPayment}
        isSubmitting={isRecordingPayment}
      />

      <InvoiceDeleteDialog
        invoiceId={invoiceToDeleteId}
        onOpenChange={(open) => !open && setInvoiceToDeleteId(null)}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />

      <InvoiceCancelDialog
        invoice={invoiceToCancel}
        onOpenChange={(open) => !open && setInvoiceToCancel(null)}
        deleteAssociatedQuote={deleteAssociatedQuote}
        onDeleteAssociatedQuoteChange={setDeleteAssociatedQuote}
        onConfirm={confirmCancelInvoice}
        isCancelling={isCancelling}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="invoices"
      />
    </div>
  )
}
