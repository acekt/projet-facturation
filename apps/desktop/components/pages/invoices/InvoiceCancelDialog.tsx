"use client";

import * as React from "react";
import { RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import { DetailsNote } from "@/components/features/common/DetailsDialog";
import { SwitchRow } from "@/components/features/common/SwitchRow";
import { useStore, type Invoice } from "@/lib/store";
import { displayDocumentNumber } from "@/lib/utils/document-number";

interface InvoiceCancelDialogProps {
  invoice: Invoice | null;
  onOpenChange: (open: boolean) => void;
  deleteAssociatedQuote: boolean;
  onDeleteAssociatedQuoteChange: (val: boolean) => void;
  onConfirm: () => Promise<boolean>;
}

export function InvoiceCancelDialog({
  invoice,
  onOpenChange,
  deleteAssociatedQuote,
  onDeleteAssociatedQuoteChange,
  onConfirm,
}: InvoiceCancelDialogProps) {
  // Mission 09, lot 2 (décision du 2026-11-24) : l'annulation rouvre le devis d'origine ; on l'annonce clairement.
  const quoteNumber = useStore((s) => (invoice?.quoteId ? s.quotes.find((q) => q.id === invoice.quoteId)?.number : undefined));
  const quoteLabel = quoteNumber ? `Le devis ${displayDocumentNumber(quoteNumber)}` : "Le devis d'origine";
  return (
    <ConfirmDialog
      open={invoice !== null}
      onOpenChange={onOpenChange}
      title={`Annuler la facture ${displayDocumentNumber(invoice?.number)}\u00a0?`}
      description="Un avoir du même montant sera émis pour annuler cette facture en comptabilité. Cette action est définitive."
      cancelLabel="Garder la facture"
      confirmLabel="Annuler la facture"
      pendingLabel="Annulation…"
      onConfirm={onConfirm}
    >
      {invoice?.quoteId && (
        <div className="space-y-4">
          <DetailsNote icon={deleteAssociatedQuote ? Trash2 : RotateCcw} tone={deleteAssociatedQuote ? "corail" : "royal"}>
            {deleteAssociatedQuote
              ? `${quoteLabel} sera supprimé.`
              : `${quoteLabel} redeviendra «\u00a0En attente\u00a0» et pourra être converti à nouveau, par exemple pour émettre une facture corrigée.`}
          </DetailsNote>
          <SwitchRow id="cancel-delete-quote" label="Supprimer aussi le devis d'origine" checked={deleteAssociatedQuote} onCheckedChange={onDeleteAssociatedQuoteChange} />
        </div>
      )}
    </ConfirmDialog>
  );
}
