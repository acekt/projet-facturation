"use client"

import * as React from "react"
import { DownloadCloud, Plus, Filter } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SortSelect, YearSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer"
import { CreateCreditNoteModal } from "@/components/features/credit-notes/CreateCreditNoteModal"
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
import { cn } from "@/lib/utils"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useCommandFilter } from "@/lib/command-navigation"
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export"
import { refundCreditNoteAction } from "@/app/actions/credit-note.actions"
import { toast } from "sonner"

export function CreditNotesPage() {
  const {
    creditNotes,
    setCreditNotes,
    invoices,
    payments,
    settings,
    user,
    viewFormat,
  } = useStore(
    useShallow((state) => ({
      creditNotes: state.creditNotes,
      setCreditNotes: state.setCreditNotes,
      invoices: state.invoices,
      payments: state.payments,
      settings: state.settings,
      user: state.user,
      viewFormat: state.viewFormat,
    }))
  )

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [statusFilter, setStatusFilter] = React.useState<string>("all")
  const [yearFilter, setYearFilter] = React.useState<string>("all")
  useCommandFilter("credit-notes", setSearchQuery, setStatusFilter)
  const [sortBy, setSortBy] = React.useState<string>("recent")
  const [currentPage, setCurrentPage] = React.useState(1)
  const currentFormat = viewFormat.creditNotes || "table"
  const itemsPerPage = 9
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null)
  const [previewNote, setPreviewNote] = React.useState<CreditNote | null>(null)
  const [detailsNote, setDetailsNote] = React.useState<CreditNote | null>(null)
  const [isCreateModalOpen, setIsCreateModalOpen] = React.useState(false)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  const canCreate = Permissions.issueCreditNote(user?.role, true)
  // Lot L4 (ADR-0100) : comme le serveur (createCreditNote), l'opérateur n'émet d'avoir que sur ses propres factures.
  const creditableInvoices = React.useMemo(
    () => invoices.filter((inv) => Permissions.issueCreditNote(user?.role, inv.created_by === user?.id)),
    [invoices, user?.role, user?.id]
  )
  const canRefundRole = Permissions.refundCreditNote(user?.role)

  const getInvoiceStatusInfo = React.useCallback(
    (invoiceId: string): InvoiceStatusInfo | null => {
      const inv = invoices.find((i) => i.id === invoiceId)
      if (!inv) return null

      const invPayments = payments.filter((p) => p.invoiceId === invoiceId)
      const paid = invPayments.reduce((acc, curr) => acc + curr.amount, 0)
      const appliedCredits = creditNotes
        .filter((cn) => cn.invoiceId === invoiceId && !cn.deletedAt && (cn.status || "").toLowerCase() !== "cancelled")
        .reduce((acc, curr) => acc + curr.total, 0)
      const remaining = Math.max(0, inv.total - paid - appliedCredits)

      return {
        status: inv.status,
        total: inv.total,
        paidAmount: paid,
        remainingAmount: remaining,
        creditedAmount: appliedCredits,
        dueDate: inv.dueDate,
        invoiceNumber: inv.number,
      }
    },
    [invoices, payments, creditNotes]
  )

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
    let open = 0, applied = 0, cancelled = 0
    for (const note of creditNotes) {
      if (note.deletedAt) continue
      const noteYear = String(note.date || note.createdAt || "").slice(0, 4)
      if (yearFilter !== "all" && noteYear !== yearFilter) continue
      const invInfo = getInvoiceStatusInfo(note.invoiceId)
      const cat = getEffectiveCreditNoteCategory(note, invInfo)
      if (cat === "applied") applied++
      else if (cat === "cancelled") cancelled++
      else open++
    }
    return { total: open + applied + cancelled, open, applied, cancelled }
  }, [creditNotes, getInvoiceStatusInfo, yearFilter])

  const filtered = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim()
    const result = creditNotes
      .filter((note) => {
        if (note.deletedAt) return false
        const noteYear = String(note.date || note.createdAt || "").slice(0, 4)
        if (yearFilter !== "all" && noteYear !== yearFilter) return false
        const invInfo = getInvoiceStatusInfo(note.invoiceId)
        const invNumber = (invInfo?.invoiceNumber || note.invoiceId || "").toLowerCase()
        const matchesSearch =
          !q ||
          note.number.toLowerCase().includes(q) ||
          note.clientName.toLowerCase().includes(q) ||
          invNumber.includes(q) ||
          (note.reason && note.reason.toLowerCase().includes(q))

        if (!matchesSearch) return false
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
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages])

  const handleDownloadPDF = async (note: CreditNote) => {
    setIsDownloading(note.id)
    try {
      const { pdf } = await import("@react-pdf/renderer")
      const { PDFDocument } = await import("@/components/pdf-document")

      const relatedInvoiceNumber = resolveCreditNoteInvoiceNumber(note, invoices)

      const blob = await pdf(
        <PDFDocument
          document={note}
          type="avoir"
          settings={settings}
          relatedInvoiceNumber={relatedInvoiceNumber}
        />
      ).toBlob()

      const url = URL.createObjectURL(blob)
      const link = document.createElement("a")
      link.href = url
      link.download = `Avoir-${note.number}.pdf`
      document.body.appendChild(link)
      link.click()
      document.body.removeChild(link)
      URL.revokeObjectURL(url)

      toast.success("PDF téléchargé avec succès")
    } catch (err) {
      console.error("PDF generation failed:", err)
      toast.error("Erreur lors de la génération du PDF")
    } finally {
      setIsDownloading(null)
    }
  }

  const handleRefundCreditNote = async (note: CreditNote) => {
    try {
      const res = await refundCreditNoteAction(note.id, "Virement Bancaire")
      if (!res.success || !res.data) {
        toast.error(res.error || "Erreur lors du remboursement de l'avoir")
        return
      }
      setCreditNotes(
        creditNotes.map((cn) =>
          cn.id === note.id
            ? {
                ...cn,
                status: res.data!.status as CreditNote["status"],
                reason: res.data!.reason || cn.reason,
              }
            : cn
        )
      )
      useStore.getState().invalidateLedgerCache()
      toast.success(
        `Avoir ${note.number} remboursé au client et imputé en sortie au Livre des comptes.`
      )
    } catch (err) {
      console.error("Failed to refund credit note:", err)
      toast.error("Erreur lors du remboursement de l'avoir")
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Avoirs & Remboursements"
          description="Gérez les notes d'avoir, réductions de créances et remboursements clients"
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
                  className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm cursor-pointer"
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

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between w-full">
              <div className="flex-1 min-w-[240px]">
                <SearchBar
                  placeholder="Rechercher par numéro d'avoir, client, numéro de facture ou motif..."
                  value={searchQuery}
                  onChange={(val) => {
                    setSearchQuery(val)
                    setCurrentPage(1)
                  }}
                  viewFormatKey="creditNotes"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Select
                  value={statusFilter}
                  onValueChange={(val) => {
                    setStatusFilter(val as "all" | "open" | "applied")
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger
                    aria-label="Filtrer par statut"
                    className="w-full sm:w-[235px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="Tous les statuts" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="all" className="text-xs font-medium">
                      Tous ({counts.total})
                    </SelectItem>
                    <SelectItem value="open" className="text-xs">
                      En attente / À rembourser ({counts.open})
                    </SelectItem>
                    <SelectItem value="applied" className="text-xs">
                      Imputés / Soldés ({counts.applied})
                    </SelectItem>
                  </SelectContent>
                </Select>
                <YearSelect
                  value={yearFilter}
                  onValueChange={(val) => {
                    setYearFilter(val)
                    setCurrentPage(1)
                  }}
                />
                <SortSelect
                  value={sortBy}
                  onValueChange={(val) => {
                    setSortBy(val)
                    setCurrentPage(1)
                  }}
                  type="currency"
                />
                <div className="text-xs text-muted-foreground whitespace-nowrap hidden lg:block font-medium">
                  {filtered.length} avoir(s)
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <CreditNoteViews
              creditNotes={paginated}
              viewFormat={viewFormat.creditNotes || "table"}
              isDownloading={isDownloading}
              getInvoiceStatusInfo={getInvoiceStatusInfo}
              onViewDetails={(note) => setDetailsNote(note)}
              onPreview={(note) => setPreviewNote(note)}
              onDownloadPDF={handleDownloadPDF}
              onRefund={handleRefundCreditNote}
              canRefund={canRefund}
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
          title={`Avoir N° ${previewNote.number}`}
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
      />
    </div>
  )
}
