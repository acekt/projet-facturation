"use client";

import * as React from "react";
import { Label } from "@workspace/ui/components/label";
import { Switch } from "@workspace/ui/components/switch";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import { useStore, type Invoice } from "@/lib/store";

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
  const quoteLabel = quoteNumber ? `Le devis ${quoteNumber}` : "Le devis d'origine";
  return (
    <ConfirmDialog
      open={invoice !== null}
      onOpenChange={onOpenChange}
      title={`Annuler la facture ${invoice?.number ?? ""} ?`}
      description="Un avoir du même montant sera émis pour annuler cette facture en comptabilité. Cette action est définitive."
      cancelLabel="Garder la facture"
      confirmLabel="Annuler la facture"
      pendingLabel="Annulation…"
      onConfirm={onConfirm}
    >
      {invoice?.quoteId && (
        <div className="space-y-3">
          <p className="text-sm text-foreground" role="note">
            {deleteAssociatedQuote
              ? `${quoteLabel} sera supprimé.`
              : `${quoteLabel} redeviendra « En attente » et pourra être converti à nouveau (par exemple pour émettre une facture corrigée).`}
          </p>
          <div className="flex items-center justify-between gap-4 p-3 rounded-lg bg-secondary/50 border border-border">
            <Label htmlFor="cancel-delete-quote" className="text-sm font-medium cursor-pointer">
              Supprimer aussi le devis d&apos;origine
            </Label>
            <Switch id="cancel-delete-quote" checked={deleteAssociatedQuote} onCheckedChange={onDeleteAssociatedQuoteChange} />
          </div>
        </div>
      )}
    </ConfirmDialog>
  );
}
