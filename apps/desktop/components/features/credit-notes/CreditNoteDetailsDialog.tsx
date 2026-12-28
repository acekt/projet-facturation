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
  RefreshCcw,
  User,
  Eye,
  Download,
  Receipt,
} from "lucide-react";
import { formatCurrency, formatDate, cn } from "@/lib/utils";
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export";
import type { CreditNote, Invoice } from "@/lib/store";
import { displayCreditNoteReason } from "@/lib/utils/credit-note-status";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";
import { StatusBadge, getInvoiceStatusVariant } from "@workspace/ui/components/status-badge";
import { CreditNoteNatureBadge, getCreditNoteNatureInfo, type InvoiceStatusInfo } from "./CreditNoteViews";

interface CreditNoteDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  creditNote: CreditNote | null;
  invoice?: Invoice | null;
  invoiceStatusInfo?: InvoiceStatusInfo | null;
  onOpenPreview: (note: CreditNote) => void;
  onDownloadPDF?: (note: CreditNote) => void;
}

export function CreditNoteDetailsDialog({
  isOpen,
  onOpenChange,
  creditNote,
  invoice,
  invoiceStatusInfo,
  onOpenPreview,
  onDownloadPDF,
}: CreditNoteDetailsDialogProps) {
  if (!creditNote) return null;

  const items = creditNote.items || [];
  const relatedInvoiceNumber = resolveCreditNoteInvoiceNumber(
    creditNote,
    invoice ? [invoice] : undefined,
    invoiceStatusInfo
  );
  const nature = getCreditNoteNatureInfo(creditNote, invoiceStatusInfo);
  const totalTaxes = (creditNote.tvaAmount || 0) + (creditNote.cssAmount || 0) + (creditNote.tpsAmount || 0);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 mb-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-orange-500/10 text-orange-600 dark:text-orange-400 flex items-center justify-center flex-shrink-0">
                <RefreshCcw className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-foreground text-base font-bold flex items-center gap-2">
                  <span>Avoir <span className="font-mono">{displayDocumentNumber(creditNote.number)}</span></span>
                </DialogTitle>
                <div className="flex items-center gap-2 mt-1">
                  <CreditNoteNatureBadge nature={nature} />
                  <span className="text-xs text-muted-foreground">Émis le {formatDate(creditNote.date)}</span>
                </div>
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>
              Détails de l'avoir {creditNote.number}
            </DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <div className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-sm">
          {/* Synthèse Financière Card */}
          <div className="p-4 rounded-xl bg-secondary/40 border border-border/60">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center sm:text-left">
              <div>
                <span className="text-xs font-medium text-orange-600 dark:text-orange-400">
                  Total TTC
                </span>
                <p className="text-base font-bold text-orange-600 dark:text-orange-400 tabular-nums mt-0.5">
                  {formatCurrency(creditNote.total)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Total brut HT
                </span>
                <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                  {formatCurrency(creditNote.subtotal)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Taxes
                </span>
                <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                  {formatCurrency(totalTaxes)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Reste à payer sur la facture
                </span>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {invoiceStatusInfo ? formatCurrency(invoiceStatusInfo.remainingAmount) : "—"}
                </p>
              </div>
            </div>
          </div>

          <DocumentTaxBreakdown
            subtotal={creditNote.subtotal}
            taxBase={creditNote.taxBase}
            cssAmount={creditNote.cssAmount}
            tpsAmount={creditNote.tpsAmount}
            tvaAmount={creditNote.tvaAmount}
            total={creditNote.total}
          />

          {/* Grille Métadonnées : Facture liée & Client */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1.5">
              <span className="text-muted-foreground font-medium flex items-center gap-1.5">
                <Receipt className="w-3.5 h-3.5 text-primary" /> Facture liée
              </span>
              <p className="font-semibold text-foreground font-mono text-sm">{relatedInvoiceNumber}</p>
              {invoice && (
                <p className="text-muted-foreground">
                  Montant initial de la facture : <span className="font-medium text-foreground">{formatCurrency(invoice.total)}</span>
                </p>
              )}
              {invoiceStatusInfo && (
                <div className="text-xs text-muted-foreground pt-0.5 flex items-center gap-1.5">
                  Statut actuel :
                  <StatusBadge variant={getInvoiceStatusVariant(invoiceStatusInfo as Parameters<typeof getInvoiceStatusVariant>[0])} />
                </div>
              )}
            </div>

            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1.5">
              <span className="text-muted-foreground font-medium flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-primary" /> Client et motif
              </span>
              <p className="font-semibold text-foreground text-sm">{creditNote.clientName || "—"}</p>
              <p className="text-muted-foreground text-xs leading-relaxed">
                <span className="font-medium text-foreground">Motif :</span> {displayCreditNoteReason(creditNote.reason) || "Non précisé"}
              </p>
            </div>
          </div>

          {/* Effet de l'avoir : le texte vient de la règle de classement, il ne peut plus la contredire. */}
          <div className={cn("p-3 rounded-lg border text-xs flex items-start gap-2.5", nature.badgeClass)} role="note">
            <Receipt className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">{nature.label}</p>
              <p className="mt-0.5">{nature.description}</p>
            </div>
          </div>

          <DocumentLinesTable items={items} />
        </div>

        {/* Footer avec actions rapides */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-border">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer"
          >
            Fermer
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {onDownloadPDF && (
              <Button
                variant="outline"
                className="gap-2 cursor-pointer"
                onClick={() => onDownloadPDF(creditNote)}
              >
                <Download className="w-4 h-4 text-muted-foreground" />
                Télécharger PDF
              </Button>
            )}
            <Button
              className="gap-2 cursor-pointer"
              onClick={() => {
                onOpenChange(false);
                onOpenPreview(creditNote);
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

