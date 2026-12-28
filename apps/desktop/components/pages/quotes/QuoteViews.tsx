"use client";

import * as React from "react";
import {
  FileText,
  MoreVertical,
  Download,
  Info,
  Trash2,
  CheckCircle2,
  Eye,
  Edit2,
  Calendar,
  Send,
  XCircle,
} from "lucide-react";
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import {
  StatusBadge,
  getQuoteStatusVariant,
} from "@workspace/ui/components/status-badge";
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
} from "@workspace/ui/components/data-table";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import type { Quote, User } from "@/lib/store";
import { effectiveQuoteStatus } from "@/lib/utils/quote-validity";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { Permissions, isDocumentOwner } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityIcon, EntityList, EntityRow } from "@/components/features/common/EntityCard";

interface QuoteViewsProps {
  quotes: Quote[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  searchQuery: string;
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser au lieu de créer un devis. */
  isFiltered?: boolean;
  onResetFilters?: () => void;
  isDownloading: string | null;
  onViewDetails: (quote: Quote) => void;
  onPreview: (quote: Quote) => void;
  onDownloadPDF: (quote: Quote) => void;
  onEdit: (quoteId: string) => void;
  onConvertToInvoice: (quoteId: string) => void;
  onDelete: (quoteId: string) => void;
  onCreateQuote: () => void;
  onChangeStatus?: (quoteId: string, status: "ENVOYE" | "REFUSE") => void;
}

interface QuoteActionDropdownProps {
  quote: Quote;
  onViewDetails: (quote: Quote) => void;
  onPreview: (quote: Quote) => void;
  onDownloadPDF: (quote: Quote) => void;
  onEdit: (quoteId: string) => void;
  onConvertToInvoice: (quoteId: string) => void;
  onDelete: (quoteId: string) => void;
  onShare?: (quote: Quote) => void;
  /** Mission 09, lot 2 : marquer le devis envoyé ou refusé (absent = action non proposée). */
  onChangeStatus?: (quoteId: string, status: "ENVOYE" | "REFUSE") => void;
  isDownloading: string | null;
  canModify: boolean;
  canDelete: boolean;
}

function QuoteActionDropdown({
  quote,
  onViewDetails,
  onPreview,
  onDownloadPDF,
  onEdit,
  onConvertToInvoice,
  onDelete,
  onShare,
  onChangeStatus,
  isDownloading,
  canModify,
  canDelete,
}: QuoteActionDropdownProps) {
  // Règle unique de validité (lib/utils/quote-validity.ts) : valable jusqu'à la fin du jour validUntil, heure locale.
  const stUpper = effectiveQuoteStatus(String(quote.status || ""), quote.validUntil).toUpperCase();
  const isConverted = stUpper === "CONVERTI";
  const isExpired = stUpper === "EXPIRED" || stUpper === "EXPIRE";
  const isExpiredOrRefused = isExpired || stUpper === "REFUSE";
  const canMarkSent = Boolean(onChangeStatus) && canModify && stUpper === "EN_ATTENTE" && !isExpired;
  const canMarkRefused = Boolean(onChangeStatus) && canModify && (stUpper === "EN_ATTENTE" || stUpper === "ENVOYE") && !isExpired;
  const isDraft = stUpper === "DRAFT" || stUpper === "BROUILLON";
  const canEditQuote = !isConverted && canModify && stUpper !== "REFUSE";
  const hasBusinessActions = canEditQuote;
  const canConvertQuote = !isConverted && !isExpiredOrRefused && !isDraft;
  const canDeleteQuote = !isConverted && canDelete;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer">
          <MoreVertical className="w-4 h-4" />
          <span className="sr-only">Actions du devis {quote.number}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-card border-border shadow-lg p-1.5 rounded-xl">
        {/* Groupe 1 : Consultation & Diffusion */}
        <DropdownMenuItem className="gap-2.5 cursor-pointer font-medium" onClick={() => setTimeout(() => onViewDetails(quote), 0)}>
          <Info className="w-4 h-4 text-primary" /> Voir les détails
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onPreview(quote), 0)}>
          <Eye className="w-4 h-4 text-muted-foreground" /> Aperçu du document (A4)
        </DropdownMenuItem>
        <DropdownMenuItem
          className="gap-2.5 cursor-pointer"
          onClick={() => setTimeout(() => { onDownloadPDF(quote) }, 0)}
          disabled={isDownloading === quote.id}
        >
          <Download className="w-4 h-4 text-muted-foreground" />
          {isDownloading === quote.id ? "Génération…" : "Télécharger PDF"}
        </DropdownMenuItem>
        {!isDraft && (
          <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onShare?.(quote), 0)}>
            <Send className="w-4 h-4 text-primary" /> Envoyer au client
          </DropdownMenuItem>
        )}

        {/* Groupe 2 : Gestion Métier */}
        {hasBusinessActions && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            {/* « Refusé » est un état final : modifier le devis ne permettrait ni de le relancer ni de le convertir. */}
            {canEditQuote && (
              <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => { onEdit(quote.id) }, 0)}>
                <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier le devis
              </DropdownMenuItem>
            )}
            {canConvertQuote && (
              <DropdownMenuItem
                className="gap-2.5 cursor-pointer font-medium"
                onClick={() => setTimeout(() => { onConvertToInvoice(quote.id) }, 0)}
              >
                <CheckCircle2 className="w-4 h-4 text-primary" /> Convertir en facture
              </DropdownMenuItem>
            )}
            {canMarkSent && (
              <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onChangeStatus?.(quote.id, "ENVOYE"), 0)}>
                <Send className="w-4 h-4 text-muted-foreground" /> Marquer comme envoyé
              </DropdownMenuItem>
            )}
            {canMarkRefused && (
              <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onChangeStatus?.(quote.id, "REFUSE"), 0)}>
                <XCircle className="w-4 h-4 text-muted-foreground" /> Marquer comme refusé
              </DropdownMenuItem>
            )}
          </>
        )}

        {/* Groupe 3 : Suppression */}
        {canDeleteQuote && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem
              className="gap-2.5 cursor-pointer text-destructive focus:text-destructive"
              onClick={() => setTimeout(() => onDelete(quote.id), 0)}
            >
              <Trash2 className="w-4 h-4 text-destructive" /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Badge de statut d'un devis : un devis en cours dont la date est passée est « Expiré », pas « En attente ». */
export function QuoteStatusBadge({ quote }: { quote: Quote }) {
  return <StatusBadge variant={getQuoteStatusVariant(effectiveQuoteStatus(String(quote.status || ""), quote.validUntil) as never)} />;
}

export function QuoteViews({
  quotes,
  viewFormat,
  user,
  searchQuery,
  isFiltered = Boolean(searchQuery),
  onResetFilters,
  isDownloading,
  onViewDetails,
  onPreview,
  onDownloadPDF,
  onEdit,
  onConvertToInvoice,
  onDelete,
  onCreateQuote,
  onChangeStatus,
}: QuoteViewsProps) {
  const [sharingQuote, setSharingQuote] = React.useState<Quote | null>(null);
  // Lot L8 (ADR-0101) : mêmes règles que le serveur (lib/permissions.ts). La suppression d'un devis est réservée
  // à l'administrateur (deleteQuote) : l'écran la proposait aussi à l'auteur, que le serveur refusait.
  const canCreate = Permissions.createQuote(user?.role);

  const actionsFor = (quote: Quote) => (
    <QuoteActionDropdown
      quote={quote}
      onViewDetails={onViewDetails}
      onPreview={onPreview}
      onDownloadPDF={onDownloadPDF}
      onEdit={onEdit}
      onConvertToInvoice={onConvertToInvoice}
      onChangeStatus={onChangeStatus}
      onDelete={onDelete}
      onShare={setSharingQuote}
      isDownloading={isDownloading}
      canModify={Permissions.manageOwnQuote(user?.role, isDocumentOwner(quote.created_by, user?.id))}
      canDelete={Permissions.deleteQuote(user?.role)}
    />
  );

  /** Validité, seulement tant qu'elle compte (devis en cours ou expiré). */
  const validityLine = (quote: Quote) => {
    const status = effectiveQuoteStatus(String(quote.status || ""), quote.validUntil).toUpperCase();
    if (!quote.validUntil || !["EN_ATTENTE", "ENVOYE", "EXPIRED", "EXPIRE"].includes(status)) return null;
    const expired = status.startsWith("EXPIR");
    return (
      <span className={cn("block text-[11px] tabular-nums whitespace-nowrap", expired ? "font-semibold text-red-700 dark:text-red-300" : "text-muted-foreground")}>
        {expired ? "Expiré le" : "Valable jusqu'au"} {formatDate(quote.validUntil)}
      </span>
    );
  };

  const listKey = quotes[0]?.id ?? "vide";

  return (
    <>
      {quotes.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ListEmptyState
            icon={FileText}
            title="Aucun devis"
            isFiltered={isFiltered}
            description="Aucun devis enregistré pour le moment. Créez votre premier devis pour commencer."
            onReset={onResetFilters}
            createLabel="Nouveau devis"
            onCreate={canCreate ? onCreateQuote : undefined}
          />
        </div>
      ) : viewFormat === "horizontal" ? (
        <EntityList layout="horizontal" resetKey={listKey}>
          {quotes.map((quote, index) => (
            <EntityRow
              key={quote.id}
              entityId={quote.id}
              index={index}
              icon={<EntityIcon><FileText /></EntityIcon>}
              title={<span className="font-mono">{displayDocumentNumber(quote.number)}</span>}
              badge={<QuoteStatusBadge quote={quote} />}
              subtitle={<>{quote.clientName || "—"} · {formatDate(quote.date)}</>}
              valueLabel="Total TTC"
              value={formatCurrency(quote.total)}
              actions={actionsFor(quote)}
            />
          ))}
        </EntityList>
      ) : viewFormat === "block" ? (
        <EntityList layout="block" resetKey={listKey}>
          {quotes.map((quote, index) => (
            <EntityCard
              key={quote.id}
              entityId={quote.id}
              index={index}
              icon={<EntityIcon><FileText /></EntityIcon>}
              badge={<QuoteStatusBadge quote={quote} />}
              actions={actionsFor(quote)}
              title={<span className="font-mono">{displayDocumentNumber(quote.number)}</span>}
              titleText={quote.number}
              footerLabel="Total TTC"
              footerValue={formatCurrency(quote.total)}
            >
              <p className="truncate font-medium" title={quote.clientName}>{quote.clientName || "—"}</p>
              <EntityCardLine icon={<Calendar />}>
                <span className="tabular-nums">{formatDate(quote.date)}</span>
              </EntityCardLine>
            </EntityCard>
          ))}
        </EntityList>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Devis</DataTableHeaderCell>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell>Date</DataTableHeaderCell>
              <DataTableHeaderCell>Statut</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Total TTC</DataTableHeaderCell>
              <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {quotes.map((quote) => (
              <DataTableRow key={quote.id} data-entity-id={quote.id}>
                <DataTableCell className="whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <EntityIcon size="sm"><FileText /></EntityIcon>
                    <span className="font-mono text-xs font-semibold text-foreground">{displayDocumentNumber(quote.number)}</span>
                  </div>
                </DataTableCell>
                <DataTableCell className="w-full max-w-[240px]">
                  <span className="block truncate" title={quote.clientName}>{quote.clientName || "—"}</span>
                  {quote.subject && <span className="block truncate text-xs font-normal text-muted-foreground" title={quote.subject}>{quote.subject}</span>}
                </DataTableCell>
                <DateCell>
                  {formatDate(quote.date)}
                  {validityLine(quote)}
                </DateCell>
                <DataTableCell className="whitespace-nowrap"><QuoteStatusBadge quote={quote} /></DataTableCell>
                <AmountCell amount={quote.total} />
                <ActionsCell>{actionsFor(quote)}</ActionsCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
      {sharingQuote && (
        <ShareDocumentModal
          open={!!sharingQuote}
          onOpenChange={(open) => !open && setSharingQuote(null)}
          document={sharingQuote}
          type="quote"
        />
      )}
    </>
  );
}
