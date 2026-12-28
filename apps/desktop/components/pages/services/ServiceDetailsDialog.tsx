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
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { Edit2 } from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import { formatStockQuantity } from "@/lib/utils/stock-item";
import type { Service, User } from "@/lib/store";
import { Permissions } from "@/lib/permissions";
import { ServiceIcon, isTrackedService } from "./ServiceViews";

interface ServiceDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  service: Service | null;
  user: User | null;
  onEdit: (service: Service) => void;
}

export function ServiceDetailsDialog({
  isOpen,
  onOpenChange,
  service,
  user,
  onEdit,
}: ServiceDetailsDialogProps) {
  if (!service) return null;

  const quantity = Number(service.stockQuantity) || 0;
  const threshold = Number(service.minStockAlert ?? 5);

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader className="p-0">
          <div className="flex items-start gap-3 min-w-0 pr-6">
            <ServiceIcon service={service} />
            <div className="min-w-0 flex-1">
              <DialogTitle className="break-words leading-snug text-base font-bold text-foreground">{service.name}</DialogTitle>
              <div className="mt-1.5">
                <StatusBadge variant="neutral" label={service.category || "Non classé"} />
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>Détails du service</DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <div className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-sm">
          <div className="p-4 rounded-xl bg-secondary/40 border border-border/60">
            <div className="text-xs font-semibold text-muted-foreground">Prix unitaire HT</div>
            <div className="text-xl font-bold tabular-nums text-foreground mt-0.5">{formatCurrency(service.unitPrice)}</div>
          </div>

          {isTrackedService(service) && (
            <div className="p-3.5 rounded-lg bg-secondary/20 border border-border/50 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="text-xs font-semibold text-muted-foreground">Stock</div>
                {quantity <= 0 ? (
                  <StatusBadge variant="danger" label="En rupture" />
                ) : quantity <= threshold ? (
                  <StatusBadge variant="warning" label="Stock faible" />
                ) : (
                  <StatusBadge variant="success" label="En stock" />
                )}
              </div>
              <dl className="grid grid-cols-3 gap-3 text-xs">
                <div className="min-w-0">
                  <dt className="text-muted-foreground">Article</dt>
                  <dd className="font-medium text-foreground mt-0.5 break-words">{service.stockItemName || service.name}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Quantité</dt>
                  <dd className="font-medium text-foreground mt-0.5 tabular-nums">{formatStockQuantity(quantity, service.unit)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Seuil d&apos;alerte</dt>
                  <dd className="font-medium text-foreground mt-0.5 tabular-nums">{threshold}</dd>
                </div>
              </dl>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-muted-foreground">Description</div>
            <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap break-words">
              {service.description?.trim() || <span className="text-muted-foreground">Aucune description</span>}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-4 border-t border-border">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {Permissions.manageCatalog(user?.role) && (
            <Button
              variant="default"
              className="gap-1.5"
              onClick={() => {
                onOpenChange(false);
                onEdit(service);
              }}
            >
              <Edit2 className="w-4 h-4" /> Modifier
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
