"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";

interface ClientDeleteDialogProps {
  client: { id: string; name: string } | null;
  onOpenChange: (open: boolean) => void;
  /** Retourne `false` si la suppression a échoué : la fenêtre reste ouverte. */
  onConfirm: (id: string) => Promise<boolean>;
}

export function ClientDeleteDialog({ client, onOpenChange, onConfirm }: ClientDeleteDialogProps) {
  return (
    <ConfirmDialog
      open={client !== null}
      onOpenChange={onOpenChange}
      title={`Supprimer le client ${client ? `«\u00a0${client.name}\u00a0»` : ""}\u00a0?`}
      description="Ses factures, devis et avoirs sont conservés. Il ne pourra plus être choisi dans un nouveau document."
      confirmLabel="Supprimer"
      pendingLabel="Suppression…"
      onConfirm={() => (client ? onConfirm(client.id) : true)}
    />
  );
}
