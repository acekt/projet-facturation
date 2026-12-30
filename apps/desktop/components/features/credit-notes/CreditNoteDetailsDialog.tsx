"use client";

import * as React from "react";
import { Download, Eye } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { StatusBadge, getInvoiceStatusVariant } from "@workspace/ui/components/status-badge";
import { DetailsDialog, DetailsNote, DetailsRows, DetailsSection, FactStrip } from "@/components/features/common/DetailsDialog";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import type { CreditNote, Invoice } from "@/lib/store";
import { formatCurrency, formatDate } from "@/lib/utils";
import { displayCreditNoteReason, getCreditNoteNatureInfo, type InvoiceStatusInfo } from "@/lib/utils/credit-note-status";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { resolveCreditNoteInvoiceNumber } from "@/lib/utils/excel-export";
import { CreditNoteNatureBadge, NATURE_LOOK } from "./CreditNoteNatureBadge";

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

  const relatedInvoiceNumber = resolveCreditNoteInvoiceNumber(creditNote, invoice ? [invoice] : undefined, invoiceStatusInfo);
  const nature = getCreditNoteNatureInfo(creditNote, invoiceStatusInfo);

  return (
    <DetailsDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<InitialsAvatar name={creditNote.clientName} className="size-12 rounded-2xl text-base" />}
      title={`Avoir ${displayDocumentNumber(creditNote.number)}`}
      description={creditNote.clientName || "Sans client"}
      status={<CreditNoteNatureBadge nature={nature} />}
      footer={
        <>
          <Button variant="outline" className="mr-auto" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {onDownloadPDF && (
            <Button variant="outline" onClick={() => onDownloadPDF(creditNote)}>
              <Download /> Télécharger PDF
            </Button>
          )}
          <Button
            onClick={() => {
              onOpenChange(false);
              onOpenPreview(creditNote);
            }}
          >
            <Eye /> Aperçu A4 (imprimer, PDF)
          </Button>
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Avoir TTC", value: formatCurrency(creditNote.total) },
          ...(invoice ? [{ label: "Facture d'origine", value: formatCurrency(invoice.total) }] : []),
          ...(invoiceStatusInfo
            ? [
                {
                  label: "Reste à payer sur la facture",
                  value: formatCurrency(invoiceStatusInfo.remainingAmount),
                  tone: invoiceStatusInfo.remainingAmount === 0 ? ("turquoise" as const) : undefined,
                },
              ]
            : []),
        ]}
      />

      {/* Le texte vient de la règle de classement, il ne peut pas la contredire. */}
      <DetailsNote {...NATURE_LOOK[nature.key]}>{nature.description}</DetailsNote>

      <DetailsSection title="Facture corrigée">
        <DetailsRows
          rows={[
            ["Numéro", <span key="numero" className="tabular-nums">{relatedInvoiceNumber}</span>],
            ...(invoiceStatusInfo
              ? [["État actuel", <StatusBadge key="etat" variant={getInvoiceStatusVariant(invoiceStatusInfo)} />] as const]
              : []),
            ["Avoir émis le", formatDate(creditNote.date) || "—"],
            ["Motif", displayCreditNoteReason(creditNote.reason) || "Non précisé"],
          ]}
        />
      </DetailsSection>

      <DocumentLinesTable items={creditNote.items || []} />

      <DocumentTaxBreakdown
        subtotal={creditNote.subtotal}
        taxBase={creditNote.taxBase}
        cssAmount={creditNote.cssAmount}
        tpsAmount={creditNote.tpsAmount}
        tvaAmount={creditNote.tvaAmount}
        total={creditNote.total}
      />
    </DetailsDialog>
  );
}
