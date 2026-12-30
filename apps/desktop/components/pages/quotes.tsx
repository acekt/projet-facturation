"use client";

import * as React from "react";
import { BadgeCheck, CalendarX2, Download, Files, Hourglass, Pencil, Plus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { formatCurrency, formatNumberOnly, getLocalTodayIso } from "@/lib/utils";
import { matchesQuoteStatus, QUOTE_STATUS_FILTERS } from "@/lib/utils/document-status";
import { quotesHeadline } from "@/lib/utils/list-headlines";
import { matchesSearch } from "@/lib/utils/text";
import { displayDocumentNumber, documentTitle } from "@/lib/utils/document-number";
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
import { PageLoading } from "@/components/features/common/PageLoading";
import { SortSelect, sortDocumentsByOption } from "@/components/features/common/SortSelect";
import { ListPanel, ListToolbar } from "@/components/features/common/ListPanel";
import { ActiveFilterTags, ListFilter, useYearGroup, type ListFilterGroup } from "@/components/features/common/ListFilter";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import { QuoteDeleteDialog } from "./quotes/QuoteDeleteDialog";
import { QuoteDetailsDialog } from "./quotes/QuoteDetailsDialog";
import { QuotePreview } from "./quotes/QuotePreview";
import { QuoteViews, type QuoteHandlers } from "./quotes/QuoteViews";
import { DataExportModal } from "@/components/features/export/DataExportModal";
import { useDocumentFilters } from "@/lib/hooks/useDocumentFilters";
import { useListPage } from "@/lib/hooks/useListPage";
import { Permissions, isDocumentOwner } from "@/lib/permissions";

/** Filtres en cartes, du plus général au plus rare. Les autres états sont dans « Filtrer ». */
const CARD_FILTERS = ["all", "pending", "CONVERTI", "expired", "draft"];

interface QuotesPageProps {
  onCreateQuote: (id?: string) => void;
}

export function QuotesPage({ onCreateQuote }: QuotesPageProps) {
  const {
    quotes,
    setQuotes,
    invoices,
    setInvoices,
    settings,
    user,
    viewFormat,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      quotes: state.quotes,
      setQuotes: state.setQuotes,
      invoices: state.invoices,
      setInvoices: state.setInvoices,
      settings: state.settings,
      user: state.user,
      viewFormat: state.viewFormat,
      isDataLoaded: state.isDataLoaded,
    }))
  );

  const filters = useDocumentFilters("quotes");
  const { debouncedSearch, statusFilter, setStatusFilter, yearFilter, sortBy } = filters;
  const view = viewFormat.quotes || "table";

  const [selectedQuote, setSelectedQuote] = React.useState<Quote | null>(null);
  const [quoteForDetails, setQuoteForDetails] = React.useState<Quote | null>(null);
  const [quoteToDeleteId, setQuoteToDeleteId] = React.useState<string | null>(null);
  const [isDownloading, setIsDownloading] = React.useState<string | null>(null);
  const [quoteToRefuse, setQuoteToRefuse] = React.useState<Quote | null>(null);
  const [quoteToConvert, setQuoteToConvert] = React.useState<Quote | null>(null);
  const convertLockRef = React.useRef(false);
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false);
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
      QUOTE_STATUS_FILTERS.map((option) => {
        const matching = yearFilteredQuotes.filter((q) => matchesQuoteStatus(q, option.value));
        return { ...option, count: matching.length, total: matching.reduce((sum, q) => sum + (q.total || 0), 0) };
      }),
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

  const { bodyRef, visible, chosen, choose, previewRef, isPreviewShown, pagination } = useListPage(filteredQuotes, view, filters.resetKey);

  const period = yearFilter === "all" ? "au total" : `en ${yearFilter}`;
  const cards = CARD_FILTERS.map((value) => {
    const { label, count, total } = statusOptions.find((option) => option.value === value)!;
    switch (value) {
      case "pending":
        return { value, label, count, hint: count > 0 ? formatNumberOnly(total) : "rien en attente", icon: Hourglass, tone: "violet" as const };
      case "CONVERTI":
        return { value, label, count, hint: count > 0 ? formatNumberOnly(total) : period, icon: BadgeCheck, tone: "turquoise" as const };
      case "expired":
        return { value, label, count, hint: count > 0 ? "à relancer" : "rien à relancer", icon: CalendarX2, tone: "ambre" as const };
      case "draft":
        return { value, label, count, hint: "à terminer", icon: Pencil, tone: "neutre" as const };
      default:
        return { value, label, count, hint: period, icon: Files, tone: "nuit" as const };
    }
  });
  const yearGroup = useYearGroup(yearFilter, filters.setYearFilter);
  const filterGroups: ListFilterGroup[] = [
    yearGroup,
    {
      label: "Autres états",
      value: activeStatus,
      neutral: "all",
      options: statusOptions.filter((option) => !CARD_FILTERS.includes(option.value)),
      onValueChange: setStatusFilter,
    },
  ];

  const todayIso = getLocalTodayIso();
  const headline = React.useMemo(() => {
    const live = quotes.filter((quote) => !quote.deletedAt);
    const pending = live.filter((quote) => matchesQuoteStatus(quote, "pending"));
    const ends = pending.map((quote) => String(quote.validUntil || "").slice(0, 10)).filter(Boolean).sort();
    return quotesHeadline({ total: live.length, pending: pending.length, nextExpiry: ends[0] }, todayIso);
  }, [quotes, todayIso]);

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

  if (!isDataLoaded) return <PageLoading label="Chargement des devis…" />;

  const handlers: QuoteHandlers = {
    onViewDetails: setQuoteForDetails,
    onPreview: setSelectedQuote,
    onDownloadPDF: handleDownloadPDF,
    onEdit: onCreateQuote,
    onConvertToInvoice: askConversion,
    onChangeStatus: handleChangeQuoteStatus,
    onDelete: setQuoteToDeleteId,
  };
  const openQuote = (quote: Quote) => (isPreviewShown ? choose(quote.id) : setQuoteForDetails(quote));

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Devis"
        illustration="avion"
        description={headline}
        actions={
          <>
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
              <Download /> Exporter
            </Button>
            {Permissions.createQuote(user?.role) && (
              <Button onClick={() => onCreateQuote()}>
                <Plus /> Nouveau devis
              </Button>
            )}
          </>
        }
      />

      <FilterCards label="État des devis" options={cards} value={activeStatus} onValueChange={setStatusFilter} />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Numéro, client ou objet"
            searchValue={filters.searchQuery}
            onSearchChange={filters.setSearchQuery}
            viewFormatKey="quotes"
            isFiltered={filters.isFiltered}
            onReset={filters.resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <SortSelect value={sortBy} onValueChange={filters.setSortBy} type="currency" />
          </ListToolbar>
        }
        pagination={{ ...pagination, itemLabel: ["devis", "devis"] }}
        aside={
          view === "table" && chosen ? (
            <QuotePreview
              ref={previewRef}
              quote={chosen}
              invoice={invoices.find((invoice) => invoice.quoteId === chosen.id && !invoice.deletedAt)}
              onViewInvoice={setPreviewInvoice}
              user={user}
              isDownloading={isDownloading}
              {...handlers}
            />
          ) : undefined
        }
      >
        <QuoteViews
          quotes={visible}
          viewFormat={view}
          user={user}
          searchQuery={filters.searchQuery}
          isFiltered={filters.isFiltered}
          onResetFilters={filters.resetFilters}
          isDownloading={isDownloading}
          selectedId={isPreviewShown ? chosen?.id : undefined}
          onOpen={openQuote}
          onCreateQuote={() => onCreateQuote()}
          {...handlers}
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
        title={`Marquer le devis ${displayDocumentNumber(quoteToRefuse?.number)} comme refusé\u00a0?`}
        description="Un devis refusé ne peut plus être modifié ni converti en facture. Cette action est définitive."
        confirmLabel="Marquer comme refusé"
        pendingLabel="Enregistrement…"
        onConfirm={() => (quoteToRefuse ? applyQuoteStatus(quoteToRefuse.id, "REFUSE") : true)}
      />

      <ConfirmDialog
        open={quoteToConvert !== null}
        onOpenChange={(open) => !open && setQuoteToConvert(null)}
        title={`Convertir le devis ${displayDocumentNumber(quoteToConvert?.number)} en facture\u00a0?`}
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

      {selectedQuote && (
        <FullScreenDocumentViewer
          data={selectedQuote}
          type="devis"
          title={documentTitle("Devis", selectedQuote.number)}
          onClose={() => setSelectedQuote(null)}
        />
      )}

      {previewInvoice && (
        <FullScreenDocumentViewer
          data={previewInvoice}
          type="facture"
          title={documentTitle("Facture", previewInvoice.number)}
          onClose={() => setPreviewInvoice(null)}
        />
      )}

      {convertedInvoiceModalData && (
        <CreationSuccessModal
          isOpen={Boolean(convertedInvoiceModalData)}
          onOpenChange={(open) => {
            if (!open) setConvertedInvoiceModalData(null);
          }}
          title="Facture émise"
          subtitle={`Le devis ${convertedInvoiceModalData.quoteNumber} est converti. Vous pouvez imprimer la facture ou l'envoyer au client.`}
          details={[
            { label: "Numéro de facture", value: convertedInvoiceModalData.invoice.number },
            { label: "Devis d'origine", value: convertedInvoiceModalData.quoteNumber },
            { label: "Client", value: convertedInvoiceModalData.invoice.clientName || "—" },
            { label: "Total TTC", value: formatCurrency(convertedInvoiceModalData.invoice.total), isAmount: true },
          ]}
          onClose={() => setConvertedInvoiceModalData(null)}
          onPreview={() => {
            const inv = convertedInvoiceModalData.invoice;
            setConvertedInvoiceModalData(null);
            setPreviewInvoice(inv);
          }}
          previewLabel="Aperçu de la facture"
        />
      )}

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="quotes"
        initialStatus={activeStatus}
        initialPeriod={yearFilter === "all" ? "all" : `year:${yearFilter}`}
      />
    </div>
  );
}
