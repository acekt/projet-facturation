"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";

interface InvoiceDeleteDialogProps {
  invoiceId: string | null;
  onOpenChange: (open: boolean) => void;
  /** Retourne `false` si le serveur a refusé : la fenêtre reste ouverte. */
  onConfirm: (id: string) => Promise<boolean>;
}

/** Seul un brouillon se supprime ; une facture émise s'annule par avoir. */
export function InvoiceDeleteDialog({ invoiceId, onOpenChange, onConfirm }: InvoiceDeleteDialogProps) {
  return (
    <ConfirmDialog
      open={invoiceId !== null}
      onOpenChange={onOpenChange}
      title="Supprimer ce brouillon&nbsp;?"
      description="Le brouillon sera retiré de vos factures. Aucun numéro de facture n'est perdu."
      confirmLabel="Supprimer"
      pendingLabel="Suppression…"
      onConfirm={() => (invoiceId ? onConfirm(invoiceId) : true)}
    />
  );
}
