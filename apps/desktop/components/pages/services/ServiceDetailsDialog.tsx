"use client";

import * as React from "react";
import { PackageSearch, Pencil } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DetailsDialog, DetailsNote, DetailsRows, DetailsSection, FactStrip } from "@/components/features/common/DetailsDialog";
import { StockGauge, StockLevelBadge } from "@/components/features/common/StockLevel";
import type { Service, User } from "@/lib/store";
import { formatCurrency, formatNumberOnly } from "@/lib/utils";
import { formatDayInWords } from "@/lib/utils/date-time";
import { plural } from "@/lib/utils/french";
import { Permissions } from "@/lib/permissions";
import type { ServiceUsage } from "@/lib/utils/service-usage";
import { getStockItemName, getStockThreshold, getStockValue } from "@/lib/utils/stock-item";
import { ServiceIcon, categoryOf, isTrackedService } from "./ServiceIcon";
import { stockNote } from "./ServicePreview";
import { getServiceStockLabel, openInStock } from "./ServiceViews";

interface ServiceDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  service: Service | null;
  usage?: ServiceUsage;
  user: User | null;
  todayIso: string;
  onEdit: (service: Service) => void;
}

export function ServiceDetailsDialog({ isOpen, onOpenChange, service, usage, user, todayIso, onEdit }: ServiceDetailsDialogProps) {
  if (!service) return null;
  const tracked = isTrackedService(service);
  const note = tracked ? stockNote(service) : null;
  const close = (then: () => void) => () => {
    onOpenChange(false);
    then();
  };

  return (
    <DetailsDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<ServiceIcon service={service} className="size-12 rounded-2xl" />}
      title={service.name}
      description={categoryOf(service)}
      status={tracked ? <StockLevelBadge item={service} /> : undefined}
      footer={
        <>
          <Button variant="outline" className="mr-auto" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {tracked && (
            <Button variant="outline" onClick={close(() => openInStock(service))}>
              <PackageSearch /> Ouvrir dans le stock
            </Button>
          )}
          {Permissions.manageCatalog(user?.role) && (
            <Button onClick={close(() => onEdit(service))}>
              <Pencil /> Modifier
            </Button>
          )}
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Prix unitaire HT", value: formatCurrency(service.unitPrice) },
          ...(tracked
            ? [
                { label: "En stock", value: getServiceStockLabel(service) },
                { label: "Valeur au prix de vente", value: formatCurrency(getStockValue(service)) },
              ]
            : [{ label: "Factures émises", value: formatNumberOnly(usage?.invoiceCount ?? 0) }]),
        ]}
      />

      {note && (
        <div className="space-y-3.5">
          <p className="flex items-baseline justify-between gap-3 text-sm text-muted-foreground tabular-nums">
            <span>{getServiceStockLabel(service)} en stock</span>
            <span>Seuil {formatNumberOnly(getStockThreshold(service))}</span>
          </p>
          <StockGauge item={service} />
          <DetailsNote icon={note.icon} tone={note.tone}>{note.text}</DetailsNote>
        </div>
      )}

      <DetailsSection title="Description">
        <p className="text-sm break-words whitespace-pre-wrap text-foreground">
          {service.description?.trim() || <span className="text-muted-foreground">Aucune description.</span>}
        </p>
      </DetailsSection>

      <DetailsSection title="Utilisation">
        <DetailsRows
          rows={[
            ...(tracked ? ([["Nom dans la gestion de stock", getStockItemName(service)]] as const) : []),
            ["Unité", service.unit?.trim() || "Unité"],
            [
              "Facturation",
              usage ? `${formatNumberOnly(usage.invoiceCount)} facture${plural(usage.invoiceCount)}, dernière le ${formatDayInWords(usage.lastOn, todayIso, "long", "—")}` : "Pas encore facturé",
            ],
          ]}
        />
      </DetailsSection>
    </DetailsDialog>
  );
}
