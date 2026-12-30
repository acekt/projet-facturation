"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";

interface QuoteDeleteDialogProps {
  quoteId: string | null;
  onOpenChange: (open: boolean) => void;
  /** Retourne `false` si le serveur a refusé : la fenêtre reste ouverte. */
  onConfirm: (id: string) => Promise<boolean>;
}

export function QuoteDeleteDialog({ quoteId, onOpenChange, onConfirm }: QuoteDeleteDialogProps) {
  return (
    <ConfirmDialog
      open={quoteId !== null}
      onOpenChange={onOpenChange}
      title="Supprimer ce devis&nbsp;?"
      description="Le devis sera retiré de la liste. La suppression est notée dans le journal d'audit."
      confirmLabel="Supprimer"
      pendingLabel="Suppression…"
      onConfirm={() => (quoteId ? onConfirm(quoteId) : true)}
    />
  );
}
