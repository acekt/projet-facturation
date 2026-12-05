"use client";

import * as React from "react";
import { Plus, DownloadCloud, Filter } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { cn, formatCurrency } from "@/lib/utils";
import { isPendingQuote } from "@/lib/utils/counters";
import { useStore, type Quote, type Invoice } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { getErrorMessage } from "@/lib/utils/action-error";
import { toast } from "sonner";
import { exportQuotesToExcel } from "@/lib/services/ExportService";
import { getQuotes, deleteQuote, convertQuoteToInvoice, updateQuoteStatus } from "@/app/actions/quote.actions";
import { toUserMessage } from "@/lib/utils/action-error";
import { getInvoices } from "@/app/actions/invoice.actions";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { PageHeader } from "@/components/features/common/PageHeader";
import { SortSelect, YearSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { QuoteDeleteDialog } from "./quotes/QuoteDeleteDialog";
import { QuoteDetailsDialog } from "./quotes/QuoteDetailsDialog";
import { QuoteViews } from "./quotes/QuoteViews";
import { DataExportModal } from "@/components/features/export/DataExportModal";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useCommandFilter } from "@/lib/command-navigation";
import { Permissions } from "@/lib/permissions";

interface QuotesPageProps {
  onCreateQuote: (id?: string) => void;
}

export function QuotesPage({ onCreateQuote }: QuotesPageProps) {
  const {
    quotes,
    setQuotes,
    setInvoices,
    settings,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      quotes: state.quotes,
      setQuotes: state.setQuotes,
      setInvoices: state.setInvoices,
      settings: state.settings,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  );

  const [searchQuery, setSearchQuery] = React.useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const [currentPage, setCurrentPage] = React.useState(1);
  const currentFormat = viewFormat.quotes || "table";
  const itemsPerPage = 9;

  const [selectedQuote, setSelectedQuote] = React.useState<Quote | null>(null);
  const [quoteForDetails, setQuoteForDetails] = React.useState<Quote | null>(null);
  const [quoteToDeleteId, setQuoteToDeleteId] = React.useState<string | null>(null);
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [yearFilter, setYearFilter] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<string>("recent");
  useCommandFilter("quotes", setSearchQuery, setStatusFilter);
  const [convertedInvoiceModalData, setConvertedInvoiceModalData] = React.useState<{
    invoice: Invoice;
    quoteNumber: string;
  } | null>(null);
  const [previewInvoice, setPreviewInvoice] = React.useState<Invoice | null>(null);

  const yearFilteredQuotes = React.useMemo(() => {
    return quotes.filter((q) => {
      if (q.deletedAt) return false;
      if (yearFilter === "all") return true;
      return (q.date && q.date.startsWith(yearFilter)) || (q.number && q.number.endsWith(`/${yearFilter}`));
    });
  }, [quotes, yearFilter]);

  const quoteCounts = React.useMemo(() => {
    let draft = 0, pending = 0, converted = 0, refusedExpired = 0;
    const todayStr = new Date().toISOString().split("T")[0];
    for (const q of yearFilteredQuotes) {
      const st = (q.status as string || "").toUpperCase();
      const isExpired = Boolean(q.validUntil && st !== "CONVERTI" && st !== "DRAFT" && st !== "BROUILLON" && q.validUntil < todayStr);
      if (st === "DRAFT" || st === "BROUILLON") draft++;
      else if (st === "CONVERTI") converted++;
      else if (st === "REFUSE" || st === "EXPIRE" || st === "EXPIRED" || isExpired) refusedExpired++;
      else if (isPendingQuote(q, todayStr)) pending++;
    }
    return { draft, pending, converted, refusedExpired };
  }, [yearFilteredQuotes]);

  const filteredQuotes = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase();
    const todayStr = new Date().toISOString().split("T")[0];
    const matching = yearFilteredQuotes.filter((quote) => {
      const matchesSearch =
        (quote.number || "").toLowerCase().includes(q) ||
        (quote.clientName || "").toLowerCase().includes(q) ||
        (quote.subject || "").toLowerCase().includes(q);

      if (!matchesSearch) return false;
      if (statusFilter === "all") return true;

      const st = (quote.status as string || "").toUpperCase();
      const isExpired = Boolean(quote.validUntil && st !== "CONVERTI" && st !== "DRAFT" && st !== "BROUILLON" && quote.validUntil < todayStr);

      if (statusFilter === "draft") {
        return st === "DRAFT" || st === "BROUILLON";
      }
      if (statusFilter === "pending") {
        return isPendingQuote(quote, todayStr);
      }
      if (statusFilter === "CONVERTI") {
        return st === "CONVERTI";
      }
      if (statusFilter === "refused_expired") {
        return isExpired || st === "REFUSE" || st === "EXPIRE" || st === "EXPIRED";
      }
      return quote.status === statusFilter;
    });
    return sortDocumentsByOption(matching, sortBy);
  }, [yearFilteredQuotes, debouncedSearch, statusFilter, sortBy]);

  const totalPages = Math.ceil(filteredQuotes.length / itemsPerPage) || 1;
  const safePage = Math.min(currentPage, Math.max(1, totalPages));
  const paginatedQuotes = filteredQuotes.slice(
    (safePage - 1) * itemsPerPage,
    safePage * itemsPerPage
  );

  React.useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter, yearFilter]);

  const handleDelete = async (id: string) => {
    if (isDeleting) return;
    setIsDeleting(true);
    try {
      const response = await deleteQuote(id);
      if (!response.success) {
        // Mission 09 (C9) : le message du serveur est affiché, codes techniques traduits.
        toast.error(toUserMessage(response.error, "La suppression du devis a échoué."));
        return;
      }
      toast.success("Devis supprimé");
      setQuoteToDeleteId(null);
      const updatedQuotes = await getQuotes();
      if (updatedQuotes.success && updatedQuotes.data) {
        setQuotes(updatedQuotes.data);
      }
    } catch {
      toast.error("Erreur lors de la suppression");
    } finally {
      setIsDeleting(false);
    }
  };

  const handleDownloadPDF = async (quote: Quote) => {
    if (window.electron?.exportPDF) {
      setSelectedQuote(quote);
      return;
    }

    const toastId = toast.loading("Génération du PDF...");
    try {
      setIsDownloading(quote.id);
      const { pdf } = await import("@react-pdf/renderer");
      const { PDFDocument } = await import("@/components/pdf-document");
      const blob = await pdf(
        <PDFDocument document={quote} type="devis" settings={settings} />
      ).toBlob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `DEVIS_${quote.number}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      toast.success("Téléchargement démarré", { id: toastId });
    } catch (error) {
      console.error("PDF Error:", error);
      toast.error("Erreur lors de la génération du PDF", { id: toastId });
    } finally {
      setIsDownloading(null);
    }
  };

  // Mission 09, lot 2 : un devis peut être marqué envoyé ou refusé (transition contrôlée et tracée par le serveur).
  const handleChangeQuoteStatus = async (quoteId: string, status: "ENVOYE" | "REFUSE") => {
    const response = await updateQuoteStatus(quoteId, status);
    if (!response.success) {
      toast.error(toUserMessage(response.error, "Le changement de statut du devis a échoué."));
      return;
    }
    toast.success(status === "ENVOYE" ? "Devis marqué comme envoyé." : "Devis marqué comme refusé.");
    const updated = await getQuotes();
    if (updated.success && updated.data) setQuotes(updated.data);
  };
  const handleConvertToInvoice = async (quoteId: string) => {
    try {
      const targetQuote = quotes.find((q) => q.id === quoteId);
      const response = await convertQuoteToInvoice(quoteId);
      if (!response.success || !response.data) {
        throw new Error(toUserMessage(response.error, "La conversion du devis a échoué."));
      }

      const [newQuotes, newInvoices] = await Promise.all([
        getQuotes(),
        getInvoices(),
      ]);

      if (newQuotes.success && newQuotes.data) setQuotes(newQuotes.data);
      if (newInvoices.success && newInvoices.data) {
        setInvoices(newInvoices.data);
        void useStore.getState().refreshStockData(true);
        useStore.getState().invalidateLedgerCache();
        const createdInv = newInvoices.data.find((inv) => inv.id === response.data?.invoiceId);
        if (createdInv) {
          const guaranteedItems =
            Array.isArray(createdInv.items) && createdInv.items.length > 0
              ? createdInv.items
              : Array.isArray(response.data?.items) && response.data.items.length > 0
                ? response.data.items
                : Array.isArray(targetQuote?.items)
                  ? targetQuote.items.map((qi) => ({
                      id: qi.id,
                      invoiceId: createdInv.id,
                      serviceId: qi.serviceId ?? null,
                      description: qi.description,
                      quantity: qi.quantity,
                      unitPrice: qi.unitPrice,
                      total: qi.total,
                    }))
                  : [];
          setConvertedInvoiceModalData({
            invoice: { ...createdInv, items: guaranteedItems },
            quoteNumber: targetQuote?.number || "DEVIS",
          });
        }
      }
    } catch (error: unknown) {
      toast.error(`Erreur: ${getErrorMessage(error)}`);
    }
  };

  if (!isDataLoaded) {
    return (
      <div className="flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-4 border-primary border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted-foreground font-medium">Chargement des devis...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Devis"
          description="Gérez vos propositions commerciales et proformas"
          actions={
            <>
              <Button
                variant="outline"
                onClick={() => setIsExportModalOpen(true)}
                className="gap-2 hidden sm:flex cursor-pointer"
              >
                <DownloadCloud className="w-4 h-4" />
                Export Excel
              </Button>
              {Permissions.createQuote(user?.role) && (
                <Button
                  onClick={() => onCreateQuote()}
                  variant="primary-shadow"
                  className="gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Nouveau devis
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
                  placeholder="Rechercher un devis (numéro, client, objet)..."
                  value={searchQuery}
                  onChange={(val) => {
                    setSearchQuery(val);
                    setCurrentPage(1);
                  }}
                  viewFormatKey="quotes"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Select
                  value={statusFilter}
                  onValueChange={(val) => {
                    setStatusFilter(val);
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger
                    aria-label="Filtrer par statut"
                    className="w-full sm:w-[215px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="Tous les statuts" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="all" className="text-xs font-medium">
                      Tous ({yearFilteredQuotes.length})
                    </SelectItem>
                    <SelectItem value="draft" className="text-xs">
                      Brouillons ({quoteCounts.draft})
                    </SelectItem>
                    <SelectItem value="pending" className="text-xs">
                      En attente ({quoteCounts.pending})
                    </SelectItem>
                    <SelectItem value="CONVERTI" className="text-xs">
                      Convertis ({quoteCounts.converted})
                    </SelectItem>
                    <SelectItem value="refused_expired" className="text-xs">
                      Refusés / Expirés ({quoteCounts.refusedExpired})
                    </SelectItem>
                  </SelectContent>
                </Select>
                <YearSelect
                  value={yearFilter}
                  onValueChange={(val) => {
                    setYearFilter(val);
                    setCurrentPage(1);
                  }}
                />
                <SortSelect
                  value={sortBy}
                  onValueChange={(val) => {
                    setSortBy(val);
                    setCurrentPage(1);
                  }}
                  type="currency"
                />
                <div className="text-xs text-muted-foreground whitespace-nowrap hidden lg:block font-medium">
                  {filteredQuotes.length} devis
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <QuoteViews
              quotes={paginatedQuotes}
              viewFormat={viewFormat.quotes || "table"}
              user={user}
              searchQuery={searchQuery}
              isDownloading={isDownloading}
              onViewDetails={(q) => setQuoteForDetails(q)}
              onPreview={(q) => setSelectedQuote(q)}
              onDownloadPDF={handleDownloadPDF}
              onEdit={(id) => onCreateQuote(id)}
              onConvertToInvoice={handleConvertToInvoice}
              onChangeStatus={handleChangeQuoteStatus}
              onDelete={(id) => setQuoteToDeleteId(id)}
              onCreateQuote={() => onCreateQuote()}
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

      <QuoteDetailsDialog
        isOpen={Boolean(quoteForDetails)}
        onOpenChange={(open) => !open && setQuoteForDetails(null)}
        quote={quoteForDetails}
        onOpenPreview={(q) => {
          setQuoteForDetails(null);
          setSelectedQuote(q);
        }}
        onConvertToInvoice={handleConvertToInvoice}
        onEdit={(id) => onCreateQuote(id)}
      />

      <QuoteDeleteDialog
        quoteId={quoteToDeleteId}
        onOpenChange={(open) => !open && setQuoteToDeleteId(null)}
        onConfirm={handleDelete}
        isDeleting={isDeleting}
      />

      {
    selectedQuote && (
      <FullScreenDocumentViewer
        data={selectedQuote}
        type="devis"
        title={`Devis N° ${selectedQuote.number}`}
        onClose={() => setSelectedQuote(null)}
      />
    )
  }

  {
    previewInvoice && (
      <FullScreenDocumentViewer
        data={previewInvoice}
        type="facture"
        title={`Facture N° ${previewInvoice.number}`}
        onClose={() => setPreviewInvoice(null)}
      />
    )
  }

  {
    convertedInvoiceModalData && (
      <CreationSuccessModal
        isOpen={Boolean(convertedInvoiceModalData)}
        onOpenChange={(open) => {
          if (!open) setConvertedInvoiceModalData(null);
        }}
        title="Facture générée avec succès"
        subtitle={`Le devis ${convertedInvoiceModalData.quoteNumber} a été converti en facture active avec succès.`}
        details={[
          {
            label: "Numéro de facture",
            value: (
              <span className="font-mono font-bold text-foreground">
                {convertedInvoiceModalData.invoice.number}
              </span>
            ),
          },
          {
            label: "Devis d'origine",
            value: (
              <span className="font-mono font-medium text-foreground">
                {convertedInvoiceModalData.quoteNumber}
              </span>
            ),
          },
          {
            label: "Client destinataire",
            value: convertedInvoiceModalData.invoice.clientName || "—",
          },
          {
            label: "Total TTC",
            value: formatCurrency(convertedInvoiceModalData.invoice.total),
            isAmount: true,
          },
        ]}
        onClose={() => setConvertedInvoiceModalData(null)}
        onPreview={() => {
          const inv = convertedInvoiceModalData.invoice;
          setConvertedInvoiceModalData(null);
          setPreviewInvoice(inv);
        }}
        previewLabel="Aperçu Facture"
      />
    )
  }

  <DataExportModal
    open={isExportModalOpen}
    onOpenChange={setIsExportModalOpen}
    defaultScope="quotes"
  />
    </div >
  );
}
