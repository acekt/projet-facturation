"use client";

import * as React from "react";
import { Plus, DownloadCloud } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { formatCurrency } from "@/lib/utils";
import { matchesQuoteStatus, QUOTE_STATUS_FILTERS } from "@/lib/utils/document-status";
import { matchesSearch } from "@/lib/utils/text";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { downloadDocumentPdf } from "@/lib/utils/document-pdf";
import { useStore, type Quote, type Invoice } from "@/lib/store";
import { useShallow } from "zustand/react/shallow";
import { toast } from "sonner";
import { getQuotes, deleteQuote, convertQuoteToInvoice, updateQuoteStatus } from "@/app/actions/quote.actions";
import { toUserMessage } from "@/lib/utils/action-error";
import { getInvoices } from "@/app/actions/invoice.actions";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal";
import { PageHeader } from "@/components/features/common/PageHeader";
import { SortSelect, YearSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect";
import { FilterSelect, ListPanel, ListToolbar } from "@/components/features/common/ListPanel";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import { QuoteDeleteDialog } from "./quotes/QuoteDeleteDialog";
import { QuoteDetailsDialog } from "./quotes/QuoteDetailsDialog";
import { QuoteViews } from "./quotes/QuoteViews";
import { DataExportModal } from "@/components/features/export/DataExportModal";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { useCommandFilter } from "@/lib/command-navigation";
import { Permissions, isDocumentOwner } from "@/lib/permissions";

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
  const itemsPerPage = 9;

  const [selectedQuote, setSelectedQuote] = React.useState<Quote | null>(null);
  const [quoteForDetails, setQuoteForDetails] = React.useState<Quote | null>(null);
  const [quoteToDeleteId, setQuoteToDeleteId] = React.useState<string | null>(null);
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null);
  const [quoteToRefuse, setQuoteToRefuse] = React.useState<Quote | null>(null);
  const [quoteToConvert, setQuoteToConvert] = React.useState<Quote | null>(null);
  const convertLockRef = React.useRef(false);
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false);
  const [statusFilter, setStatusFilter] = React.useState<string>("all");
  const [yearFilter, setYearFilter] = React.useState<string>("all");
  const [sortBy, setSortBy] = React.useState<string>("recent");

  const resetFilters = React.useCallback(() => {
    setSearchQuery("");
    setStatusFilter("all");
    setYearFilter("all");
  }, []);
  useCommandFilter("quotes", { setSearchQuery, setStatusFilter, resetFilters });
  const isFiltered = searchQuery.trim() !== "" || statusFilter !== "all" || yearFilter !== "all";
  const [convertedInvoiceModalData, setConvertedInvoiceModalData] = React.useState<{
    invoice: Invoice;
    quoteNumber: string;
  } | null>(null);
  const [previewInvoice, setPreviewInvoice] = React.useState<Invoice | null>(null);

  const yearFilteredQuotes = React.useMemo(() => {
    return quotes.filter((q) => {
      if (q.deletedAt) return false;
      return yearFilter === "all" || String(q.date || "").startsWith(yearFilter);
    });
  }, [quotes, yearFilter]);

  // ADR-0106 : le filtre, son compteur, le badge et l'export lisent le même statut effectif.
  const statusOptions = React.useMemo(
    () =>
      QUOTE_STATUS_FILTERS.map((option) => ({
        ...option,
        count: yearFilteredQuotes.filter((q) => matchesQuoteStatus(q, option.value)).length,
      })),
    [yearFilteredQuotes]
  );
  const activeStatus = statusOptions.some((o) => o.value === statusFilter) ? statusFilter : "all";

  const filteredQuotes = React.useMemo(() => {
    const matching = yearFilteredQuotes.filter(
      (quote) =>
        matchesSearch(debouncedSearch, quote.number, quote.clientName, quote.subject, quote.clientEmail) &&
        matchesQuoteStatus(quote, activeStatus)
    );
    return sortDocumentsByOption(matching, sortBy);
  }, [yearFilteredQuotes, debouncedSearch, activeStatus, sortBy]);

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
  }, [debouncedSearch, statusFilter, yearFilter, sortBy]);

  const handleDelete = async (id: string): Promise<boolean> => {
    try {
      const response = await deleteQuote(id);
      if (!response.success) {
        // Mission 09 (C9) : le message du serveur est affiché, codes techniques traduits.
        toast.error(toUserMessage(response.error, "La suppression du devis a échoué."));
        return false;
      }
      toast.success("Devis supprimé");
      const updatedQuotes = await getQuotes();
      if (updatedQuotes.success && updatedQuotes.data) {
        setQuotes(updatedQuotes.data);
      }
      return true;
    } catch {
      toast.error("La suppression du devis a échoué.");
      return false;
    }
  };

  const handleDownloadPDF = async (quote: Quote) => {
    if (window.electron?.exportPDF) {
      setSelectedQuote(quote);
      return;
    }

    setIsDownloading(quote.id);
    try {
      await downloadDocumentPdf({ type: "devis", document: quote, settings });
    } finally {
      setIsDownloading(null);
    }
  };

  // Mission 09, lot 2 : un devis peut être marqué envoyé ou refusé (transition contrôlée et tracée par le serveur).
  const applyQuoteStatus = async (quoteId: string, status: "ENVOYE" | "REFUSE"): Promise<boolean> => {
    try {
      const response = await updateQuoteStatus(quoteId, status);
      if (!response.success) {
        toast.error(toUserMessage(response.error, "Le changement de statut du devis a échoué."));
        return false;
      }
      toast.success(status === "ENVOYE" ? "Devis marqué comme envoyé" : "Devis marqué comme refusé");
      const updated = await getQuotes();
      if (updated.success && updated.data) setQuotes(updated.data);
      return true;
    } catch {
      toast.error("Le changement de statut du devis a échoué.");
      return false;
    }
  };

  // « Refusé » est définitif : on le confirme. « Envoyé » ne bloque rien, il s'applique tout de suite.
  const handleChangeQuoteStatus = (quoteId: string, status: "ENVOYE" | "REFUSE") => {
    if (status === "REFUSE") setQuoteToRefuse(quotes.find((q) => q.id === quoteId) ?? null);
    else void applyQuoteStatus(quoteId, status);
  };

  // La conversion émet une facture définitive et sort les articles du stock : elle se confirme, comme l'annulation.
  const askConversion = (quoteId: string) => setQuoteToConvert(quotes.find((q) => q.id === quoteId) ?? null);

  const handleConvertToInvoice = async (quoteId: string): Promise<boolean> => {
    // Un second clic pendant la conversion affichait une erreur « déjà converti » alors que tout s'était bien passé.
    if (convertLockRef.current) return false;
    convertLockRef.current = true;
    const toastId = toast.loading("Conversion du devis en facture…");
    try {
      const targetQuote = quotes.find((q) => q.id === quoteId);
      const response = await convertQuoteToInvoice(quoteId);
      if (!response.success || !response.data) {
        toast.error(toUserMessage(response.error, "La conversion du devis a échoué."), { id: toastId });
        return false;
      }
      toast.dismiss(toastId);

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
            quoteNumber: targetQuote?.number || "",
          });
        }
      }
      return true;
    } catch {
      toast.error("La conversion du devis a échoué.", { id: toastId });
      return false;
    } finally {
      convertLockRef.current = false;
    }
  };

  // Mêmes droits que le menu de la liste : la fiche proposait « Modifier » et « Convertir » sur le devis d'un collègue.
  const canManageDetailsQuote = Boolean(
    quoteForDetails && Permissions.manageOwnQuote(user?.role, isDocumentOwner(quoteForDetails.created_by, user?.id))
  );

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

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (numéro, client, objet)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            viewFormatKey="quotes"
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect label="Filtrer par statut" value={activeStatus} onValueChange={setStatusFilter} options={statusOptions} />
            <YearSelect value={yearFilter} onValueChange={setYearFilter} />
            <SortSelect value={sortBy} onValueChange={setSortBy} type="currency" />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filteredQuotes.length,
          itemLabel: ["devis", "devis"],
        }}
      >
        <QuoteViews
          quotes={paginatedQuotes}
          viewFormat={viewFormat.quotes || "table"}
          user={user}
          searchQuery={searchQuery}
          isFiltered={isFiltered}
          onResetFilters={resetFilters}
          isDownloading={isDownloading}
          onViewDetails={(q) => setQuoteForDetails(q)}
          onPreview={(q) => setSelectedQuote(q)}
          onDownloadPDF={handleDownloadPDF}
          onEdit={(id) => onCreateQuote(id)}
          onConvertToInvoice={askConversion}
          onChangeStatus={handleChangeQuoteStatus}
          onDelete={(id) => setQuoteToDeleteId(id)}
          onCreateQuote={() => onCreateQuote()}
        />
      </ListPanel>

      <QuoteDetailsDialog
        isOpen={Boolean(quoteForDetails)}
        onOpenChange={(open) => !open && setQuoteForDetails(null)}
        quote={quoteForDetails}
        onOpenPreview={(q) => {
          setQuoteForDetails(null);
          setSelectedQuote(q);
        }}
        onConvertToInvoice={canManageDetailsQuote ? askConversion : undefined}
        onEdit={canManageDetailsQuote ? (id) => onCreateQuote(id) : undefined}
      />

      <ConfirmDialog
        open={quoteToRefuse !== null}
        onOpenChange={(open) => !open && setQuoteToRefuse(null)}
        title={`Marquer le devis ${displayDocumentNumber(quoteToRefuse?.number)} comme refusé ?`}
        description="Un devis refusé ne peut plus être modifié ni converti en facture. Cette action est définitive."
        confirmLabel="Marquer comme refusé"
        pendingLabel="Enregistrement…"
        onConfirm={() => (quoteToRefuse ? applyQuoteStatus(quoteToRefuse.id, "REFUSE") : true)}
      />

      <ConfirmDialog
        open={quoteToConvert !== null}
        onOpenChange={(open) => !open && setQuoteToConvert(null)}
        title={`Convertir le devis ${displayDocumentNumber(quoteToConvert?.number)} en facture ?`}
        description={`Une facture de ${formatCurrency(quoteToConvert?.total ?? 0)} sera émise aujourd'hui pour ${quoteToConvert?.clientName || "ce client"}. Elle ne pourra plus être modifiée, et les articles suivis seront retirés du stock.`}
        confirmLabel="Émettre la facture"
        pendingLabel="Conversion…"
        tone="default"
        onConfirm={() => (quoteToConvert ? handleConvertToInvoice(quoteToConvert.id) : true)}
      />

      <QuoteDeleteDialog
        quoteId={quoteToDeleteId}
        onOpenChange={(open) => !open && setQuoteToDeleteId(null)}
        onConfirm={handleDelete}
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
        title="Facture émise"
        subtitle={`Le devis ${convertedInvoiceModalData.quoteNumber} est converti. Vous pouvez imprimer la facture ou l'envoyer au client.`}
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
            label: "Client",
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
        previewLabel="Aperçu de la facture"
      />
    )
  }

  <DataExportModal
    open={isExportModalOpen}
    onOpenChange={setIsExportModalOpen}
    defaultScope="quotes"
    initialStatus={activeStatus}
    initialPeriod={yearFilter === "all" ? "all" : `year:${yearFilter}`}
  />
    </div >
  );
}
