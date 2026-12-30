"use client";

import * as React from "react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import type { Service } from "@/lib/store";
import { formatStockQuantity } from "@/lib/utils/stock-item";

interface ServiceDeleteDialogProps {
  service: Service | null;
  onOpenChange: (open: boolean) => void;
  /** Retourne `false` si la suppression a échoué : la fenêtre reste ouverte. */
  onConfirm: (id: string) => Promise<boolean>;
}

export function ServiceDeleteDialog({ service, onOpenChange, onConfirm }: ServiceDeleteDialogProps) {
  const quantity = service?.trackStock ? Number(service.stockQuantity) || 0 : 0;
  return (
    <ConfirmDialog
      open={service !== null}
      onOpenChange={onOpenChange}
      title={`Supprimer le service ${service ? `«\u00a0${service.name}\u00a0»` : ""}\u00a0?`}
      description={
        quantity > 0
          ? `Il reste ${formatStockQuantity(quantity, service?.unit)} en stock : l'article sortira aussi de la gestion de stock. Les documents déjà émis ne changent pas.`
          : "Il ne pourra plus être choisi dans un nouveau document. Les documents déjà émis ne changent pas."
      }
      confirmLabel="Supprimer"
      pendingLabel="Suppression…"
      onConfirm={() => (service ? onConfirm(service.id) : true)}
    />
  );
}
