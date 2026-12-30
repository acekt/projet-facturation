"use client";

import * as React from "react";
import { Eye, FileCheck2, Pencil } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { DetailsDialog, DetailsNote, DetailsRows, FactStrip } from "@/components/features/common/DetailsDialog";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import type { Quote } from "@/lib/store";
import { formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { quoteState } from "@/lib/utils/document-status";
import { QUOTE_LOOK, QuoteStatusBadge } from "./QuoteStatusBadge";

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
  const { key, validity } = quoteState(quote, getLocalTodayIso());
  const canConvert = key === "waiting" || key === "sent";
  const canEdit = key !== "converted" && key !== "refused";
  const subtotal = quote.subtotal || quote.taxBase || 0;
  const close = (then: () => void) => () => {
    onOpenChange(false);
    then();
  };

  return (
    <DetailsDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<InitialsAvatar name={quote.clientName} className="size-12 rounded-2xl text-base" />}
      title={`Devis ${displayDocumentNumber(quote.number)}`}
      description={quote.clientName || "Sans client"}
      status={<QuoteStatusBadge quote={quote} />}
      footer={
        <>
          <Button variant="outline" className="mr-auto" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {canEdit && onEdit && (
            <Button variant="outline" onClick={close(() => onEdit(quote.id))}>
              <Pencil /> Modifier
            </Button>
          )}
          {canConvert && onConvertToInvoice && (
            <Button variant="outline" onClick={close(() => onConvertToInvoice(quote.id))}>
              <FileCheck2 /> Convertir en facture
            </Button>
          )}
          <Button onClick={close(() => onOpenPreview(quote))}>
            <Eye /> Aperçu A4 (imprimer, PDF)
          </Button>
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Total brut HT", value: formatCurrency(subtotal) },
          ...(quote.discount ? [{ label: "Remise", value: `−${formatCurrency(quote.discount)}` }] : []),
          { label: "Total TTC", value: formatCurrency(quote.total) },
        ]}
      />

      {key === "expired" && (
        <DetailsNote {...QUOTE_LOOK.expired}>
          {onEdit ? "Ce devis a expiré. Changez sa date de validité pour le relancer." : "Ce devis a expiré."}
        </DetailsNote>
      )}
      {key === "converted" && <DetailsNote {...QUOTE_LOOK.converted}>Ce devis est devenu une facture. Il ne se modifie plus.</DetailsNote>}
      {key === "refused" && <DetailsNote {...QUOTE_LOOK.refused}>Le client a refusé ce devis. Il ne se modifie plus.</DetailsNote>}

      <DetailsRows
        rows={[
          ...(quote.subject ? [["Objet", quote.subject] as const] : []),
          ["Date du devis", formatDate(quote.date) || "—"],
          ["Valable jusqu'au", quote.validUntil ? `${formatDate(quote.validUntil)}${validity ? ` (${validity.charAt(0).toLowerCase()}${validity.slice(1)})` : ""}` : "Sans date limite"],
          ...(quote.clientEmail ? [["E-mail du client", quote.clientEmail] as const] : []),
        ]}
      />

      <DocumentLinesTable items={quote.items || []} />

      <DocumentTaxBreakdown
        subtotal={subtotal}
        discount={quote.discount}
        taxBase={quote.taxBase}
        cssAmount={quote.cssAmount}
        tpsAmount={quote.tpsAmount}
        tvaAmount={quote.tvaAmount}
        total={quote.total}
      />
    </DetailsDialog>
  );
}
