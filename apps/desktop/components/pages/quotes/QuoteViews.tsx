"use client";

import * as React from "react";
import { motion } from "framer-motion";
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
import { Card, CardContent } from "@workspace/ui/components/card";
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
import { EmptyState } from "@workspace/ui/components/empty-state";
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table";
import { formatCurrency, formatDate } from "@/lib/utils";
import type { Quote, User } from "@/lib/store";
import { isQuoteValidityExpired } from "@/lib/utils/quote-validity";
import { Permissions } from "@/lib/permissions";

interface QuoteViewsProps {
  quotes: Quote[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  searchQuery: string;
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
  const stUpper = String(quote.status || "").toUpperCase();
  const isConverted = stUpper === "CONVERTI";
  // Règle unique de validité (lib/utils/quote-validity.ts) : valable jusqu'à la fin du jour validUntil, heure locale.
  const isExpired = stUpper === "EXPIRED" || stUpper === "EXPIRE" || isQuoteValidityExpired(quote.validUntil);
  const isExpiredOrRefused = isExpired || stUpper === "REFUSE";
  const canMarkSent = Boolean(onChangeStatus) && canModify && stUpper === "EN_ATTENTE" && !isExpired;
  const canMarkRefused = Boolean(onChangeStatus) && canModify && (stUpper === "EN_ATTENTE" || stUpper === "ENVOYE") && !isExpired;
  const isDraft = stUpper === "DRAFT" || stUpper === "BROUILLON";
  const hasBusinessActions = !isConverted && canModify;
  const canConvertQuote = !isConverted && !isExpiredOrRefused && !isDraft;
  const canDeleteQuote = !isConverted && canDelete;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer">
          <MoreVertical className="w-4 h-4" />
          <span className="sr-only">Actions du devis</span>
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
          {isDownloading === quote.id ? "Génération..." : "Télécharger PDF"}
        </DropdownMenuItem>
        <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onShare?.(quote), 0)}>
          <Send className="w-4 h-4 text-primary" /> Partager (WhatsApp / Email)
        </DropdownMenuItem>

        {/* Groupe 2 : Gestion Métier */}
        {hasBusinessActions && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => { onEdit(quote.id) }, 0)}>
              <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier le devis
            </DropdownMenuItem>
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

export function QuoteViews({
  quotes,
  viewFormat,
  user,
  searchQuery,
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
  const isOperatorOrAdmin = Permissions.createQuote(user?.role);
  const canModify = (quote: Quote) => Permissions.manageOwnQuote(user?.role, quote.created_by === user?.id);
  const canDelete = (_quote: Quote) => Permissions.deleteQuote(user?.role);

  const scrollContainerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: "smooth" });
  }, [quotes]);

  // ── 1. VUE TABLE ──────────────────────────────────────────────────────────
  if (viewFormat === "table") {
    return (
      <>
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto min-h-0 pr-1 pb-2">
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Devis</DataTableHeaderCell>
              <DataTableHeaderCell className="min-w-[180px]">Client</DataTableHeaderCell>
              <DataTableHeaderCell>Date</DataTableHeaderCell>
              <DataTableHeaderCell>Statut</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Total</DataTableHeaderCell>
              <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {quotes.map((quote) => (
              <DataTableRow key={quote.id}>
                <DataTableCell>
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-md bg-primary/5 flex items-center justify-center text-primary flex-shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <span className="font-medium text-sm text-foreground">{quote.number}</span>
                  </div>
                </DataTableCell>
                <DataTableCell className="min-w-[180px] max-w-[320px] truncate" title={quote.clientName || "—"}>
                  <span className="font-medium text-foreground">{quote.clientName || "—"}</span>
                </DataTableCell>
                <DataTableCell>
                  <span className="text-xs text-muted-foreground">Émission : {formatDate(quote.date)}</span>
                </DataTableCell>
                <DataTableCell>
                  <StatusBadge variant={getQuoteStatusVariant(quote.status as any)} />
                </DataTableCell>
                <AmountCell amount={quote.total} />
                <ActionsCell>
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
                    canModify={canModify(quote)}
                    canDelete={canDelete(quote)}
                  />
                </ActionsCell>
              </DataTableRow>
            ))}
            {quotes.length === 0 && (
              <DataTableRow className="hover:bg-transparent">
                <DataTableCell colSpan={6} className="py-10 text-center">
                  <EmptyState
                    icon={FileText}
                    title="Aucun devis trouvé"
                    description={
                      searchQuery
                        ? "Aucun devis ne correspond à votre recherche."
                        : "Aucun devis enregistré dans cette vue. Créez votre premier devis pour commencer."
                    }
                    actionLabel={!searchQuery && isOperatorOrAdmin ? "Nouveau devis" : undefined}
                    onAction={!searchQuery && isOperatorOrAdmin ? onCreateQuote : undefined}
                  />
                </DataTableCell>
              </DataTableRow>
            )}
          </DataTableBody>
        </DataTable>
      </div>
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

  // ── 2. VUE HORIZONTALE ─────────────────────────────────────────────────────
  if (viewFormat === "horizontal") {
    return (
      <>
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto min-h-0 pr-1 pb-2">
        <div className="space-y-2">
          {quotes.map((quote, index) => (
            <motion.div
              key={quote.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.03 }}
            >
              <Card className="bg-card border-border hover:border-primary/30 transition-all shadow-sm">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground text-sm">{quote.number}</span>
                        <StatusBadge variant={getQuoteStatusVariant(quote.status as any)} />
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">{quote.clientName || "—"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 md:gap-6">
                    <div className="text-right hidden sm:block">
                      <p className="text-[9px] text-muted-foreground uppercase tracking-widest font-semibold">Total TTC</p>
                      <p className="text-lg font-semibold text-foreground tracking-tighter">
                        {formatCurrency(quote.total)}
                      </p>
                    </div>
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
                      canModify={canModify(quote)}
                      canDelete={canDelete(quote)}
                    />
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
          {quotes.length === 0 && (
            <EmptyState
              icon={FileText}
              title="Aucun devis trouvé"
              description={
                searchQuery
                  ? "Aucun devis ne correspond à votre recherche."
                  : "Aucun devis enregistré dans cette vue. Créez votre premier devis pour commencer."
              }
              actionLabel={!searchQuery && isOperatorOrAdmin ? "Nouveau devis" : undefined}
              onAction={!searchQuery && isOperatorOrAdmin ? onCreateQuote : undefined}
            />
          )}
        </div>
      </div>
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

  // ── 3. VUE BLOC / CARTES ───────────────────────────────────────────────────
  return (
    <>
    <div className="flex-1 overflow-y-auto min-h-0 pr-1">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {quotes.map((quote, index) => (
          <motion.div
            key={quote.id}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            <Card className="bg-card border-border hover:border-primary/30 transition-all group overflow-hidden shadow-sm">
              <CardContent className="p-0">
                <div className="p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div className="w-10 h-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                      <FileText className="w-5 h-5" />
                    </div>
                    <div className="flex items-center gap-2">
                      <StatusBadge variant={getQuoteStatusVariant(quote.status as any)} />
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
                        canModify={canModify(quote)}
                        canDelete={canDelete(quote)}
                      />
                    </div>
                  </div>
                  <h3 className="font-semibold text-foreground text-sm mb-1">{quote.number}</h3>
                  <p className="text-xs text-muted-foreground mb-3 font-medium">{quote.clientName || "—"}</p>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calendar className="w-3.5 h-3.5 text-primary/40" />
                    <span>{formatDate(quote.date)}</span>
                  </div>
                </div>
                <div className="bg-secondary/30 px-4 py-2 border-t border-border/50 flex items-center justify-between">
                  <div className="text-[9px] text-muted-foreground uppercase tracking-widest font-semibold">Total TTC</div>
                  <div className="font-semibold text-foreground text-sm tabular-nums">{formatCurrency(quote.total)}</div>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
        {quotes.length === 0 && (
          <div className="col-span-full">
            <EmptyState
              icon={FileText}
              title="Aucun devis trouvé"
              description={
                searchQuery
                  ? "Aucun devis ne correspond à votre recherche."
                  : "Aucun devis enregistré dans cette vue. Créez votre premier devis pour commencer."
              }
              actionLabel={!searchQuery && isOperatorOrAdmin ? "Nouveau devis" : undefined}
              onAction={!searchQuery && isOperatorOrAdmin ? onCreateQuote : undefined}
            />
          </div>
        )}
      </div>
    </div>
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
