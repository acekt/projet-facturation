"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { VisuallyHidden } from "@workspace/ui/components/visually-hidden";
import { Button } from "@workspace/ui/components/button";
import {
  FileText,
  User,
  Calendar,
  CheckCircle2,
  Eye,
  AlertCircle,
  Pencil,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import {
  StatusBadge,
  getQuoteStatusVariant,
} from "@workspace/ui/components/status-badge";
import type { Quote } from "@/lib/store";
import { effectiveQuoteStatus } from "@/lib/utils/quote-validity";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";

interface QuoteDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  quote: Quote | null;
  onOpenPreview: (quote: Quote) => void;
  onConvertToInvoice?: (quoteId: string) => void;
  onEdit?: (quoteId: string) => void;
}

export function QuoteDetailsDialog({
  isOpen,
  onOpenChange,
  quote,
  onOpenPreview,
  onConvertToInvoice,
  onEdit,
}: QuoteDetailsDialogProps) {
  if (!quote) return null;

  // Audit 24/12 (D12) : mêmes règles que le menu de la liste (QuoteViews) ; le bouton restait actif sur un
  // brouillon ou un devis refusé / échu, et le serveur refusait ensuite la conversion.
  const effectiveStatus = effectiveQuoteStatus(String(quote.status || ""), quote.validUntil);
  const stUpper = effectiveStatus.toUpperCase();
  const isConverted = stUpper === "CONVERTI";
  const isExpired = stUpper === "EXPIRED" || stUpper === "EXPIRE";
  const isDraft = stUpper === "DRAFT" || stUpper === "BROUILLON";
  const canConvert = !isConverted && !isExpired && !isDraft && stUpper !== "REFUSE";
  const items = quote.items || [];

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 mb-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-foreground text-base font-bold flex items-center gap-2">
                  <span>Devis <span className="font-mono">{displayDocumentNumber(quote.number)}</span></span>
                </DialogTitle>
                <div className="flex items-center gap-2 mt-1">
                  <StatusBadge variant={getQuoteStatusVariant(effectiveStatus as never)} />
                  <span className="text-xs text-muted-foreground">Émis le {formatDate(quote.date)}</span>
                </div>
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>
              Détails du devis {quote.number}
            </DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <div className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-sm">
          {/* Synthèse Financière Card */}
          <div className="p-4 rounded-xl bg-secondary/40 border border-border/60">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center sm:text-left">
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Total brut HT
                </span>
                <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                  {formatCurrency(quote.subtotal || quote.taxBase || 0)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Remise
                </span>
                <p className="text-base font-bold text-muted-foreground tabular-nums mt-0.5">
                  {quote.discount ? `-${formatCurrency(quote.discount)}` : formatCurrency(0)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Net HT
                </span>
                <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                  {formatCurrency(Math.max(0, (quote.subtotal || quote.taxBase || 0) - (quote.discount || 0)))}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-primary">
                  Total TTC
                </span>
                <p className="text-base font-bold text-primary tabular-nums mt-0.5">
                  {formatCurrency(quote.total)}
                </p>
              </div>
            </div>
          </div>

          <DocumentTaxBreakdown
            subtotal={quote.subtotal || quote.taxBase || 0}
            discount={quote.discount}
            taxBase={quote.taxBase}
            cssAmount={quote.cssAmount}
            tpsAmount={quote.tpsAmount}
            tvaAmount={quote.tvaAmount}
          />

          {quote.subject && (
            <p className="text-sm text-foreground break-words">
              <span className="text-muted-foreground">Objet : </span>
              {quote.subject}
            </p>
          )}

          {/* Grille Métadonnées Client & Validité */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1">
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <User className="w-3.5 h-3.5 text-primary" /> Client destinataire
              </div>
              <p className="text-foreground font-semibold text-sm truncate" title={quote.clientName || ""}>
                {quote.clientName || "—"}
              </p>
              {quote.clientEmail && (
                <p className="text-muted-foreground text-[11px] truncate">{quote.clientEmail}</p>
              )}
            </div>

            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1">
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Validité de l'offre
              </div>
              <p className="text-foreground font-semibold text-sm tabular-nums">
                {quote.validUntil ? formatDate(quote.validUntil) : "Sans date limite"}
              </p>
              {isExpired && (
                <p className="text-rose-600 dark:text-rose-400 font-semibold text-[11px] flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Devis expiré : modifiez sa date de validité pour le relancer
                </p>
              )}
            </div>
          </div>

          {/* Traçabilité conversion */}
          {isConverted && (
            <div className="p-3 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/50 flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="text-xs text-emerald-900 dark:text-emerald-300">
                <span className="font-semibold">Devis converti en facture.</span> Il ne peut plus être modifié.
              </div>
            </div>
          )}

          <DocumentLinesTable items={items} />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-border">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Fermer
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            {!isConverted && stUpper !== "REFUSE" && onEdit && (
              <Button
                variant="outline"
                className="gap-2 cursor-pointer"
                onClick={() => {
                  onOpenChange(false);
                  onEdit(quote.id);
                }}
              >
                <Pencil className="w-4 h-4" />
                Modifier
              </Button>
            )}
            {canConvert && onConvertToInvoice && (
              <Button
                variant="outline"
                className="gap-2 cursor-pointer"
                onClick={() => {
                  onOpenChange(false);
                  onConvertToInvoice(quote.id);
                }}
              >
                <CheckCircle2 className="w-4 h-4" />
                Convertir en facture
              </Button>
            )}
            <Button
              className="gap-2 cursor-pointer"
              onClick={() => {
                onOpenChange(false);
                onOpenPreview(quote);
              }}
            >
              <Eye className="w-4 h-4" />
              Aperçu A4 (imprimer, PDF)
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

