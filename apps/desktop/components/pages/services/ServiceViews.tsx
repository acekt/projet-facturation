"use client";

import * as React from "react";
import { MoreVertical, Edit2, Trash2, Briefcase, Boxes, Tag, Info, FileText } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table";
import { formatCurrency } from "@/lib/utils";
import type { Service, User } from "@/lib/store";
import { formatStockQuantity } from "@/lib/utils/stock-item";
import { Permissions } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityIcon, EntityList, EntityRow } from "@/components/features/common/EntityCard";

interface ServiceViewsProps {
  services: Service[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  isFiltered: boolean;
  onResetFilters: () => void;
  onViewDetails: (service: Service) => void;
  onEdit: (service: Service) => void;
  onDelete: (service: Service) => void;
  onOpenCreate: () => void;
}

export function isTrackedService(service: Pick<Service, "trackStock">): boolean {
  return Number(service.trackStock) === 1;
}

/** « 12 unités », ou `null` pour une prestation sans stock. */
export function getServiceStockLabel(service: Service): string | null {
  return isTrackedService(service) ? formatStockQuantity(Number(service.stockQuantity) || 0, service.unit) : null;
}

export function ServiceIcon({ service, size }: { service: Service; size?: "sm" | "md" }) {
  return <EntityIcon size={size}>{isTrackedService(service) ? <Boxes /> : <Briefcase />}</EntityIcon>;
}

export function ServiceViews({
  services,
  viewFormat,
  user,
  isFiltered,
  onResetFilters,
  onViewDetails,
  onEdit,
  onDelete,
  onOpenCreate,
}: ServiceViewsProps) {
  const canManage = Permissions.manageCatalog(user?.role);

  const actionsFor = (service: Service) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer">
          <MoreVertical className="w-4 h-4" />
          <span className="sr-only">Actions du service {service.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-card border-border shadow-lg p-1.5 rounded-xl">
        <DropdownMenuItem className="gap-2.5 cursor-pointer font-medium" onClick={() => setTimeout(() => onViewDetails(service), 0)}>
          <Info className="w-4 h-4 text-primary" /> Voir les détails
        </DropdownMenuItem>
        {canManage && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onEdit(service), 0)}>
              <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier
            </DropdownMenuItem>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem
              className="gap-2.5 cursor-pointer text-destructive focus:text-destructive"
              onClick={() => setTimeout(() => onDelete(service), 0)}
            >
              <Trash2 className="w-4 h-4 text-destructive" /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (services.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <ListEmptyState
          icon={Briefcase}
          title="Aucun service"
          isFiltered={isFiltered}
          description="Le catalogue est vide. Enregistrez vos prestations et vos articles pour les choisir dans les devis et les factures."
          onReset={onResetFilters}
          createLabel="Nouveau service"
          onCreate={canManage ? onOpenCreate : undefined}
        />
      </div>
    );
  }

  const listKey = services[0]?.id ?? "vide";

  if (viewFormat === "horizontal") {
    return (
      <EntityList layout="horizontal" resetKey={listKey}>
        {services.map((service, index) => {
          const stock = getServiceStockLabel(service);
          return (
            <EntityRow
              key={service.id}
              entityId={service.id}
              index={index}
              icon={<ServiceIcon service={service} />}
              title={service.name}
              badge={<StatusBadge variant="neutral" label={service.category || "Non classé"} />}
              subtitle={[stock && `En stock : ${stock}`, service.description].filter(Boolean).join(" · ") || "Aucune description"}
              valueLabel="Prix unitaire HT"
              value={formatCurrency(service.unitPrice)}
              actions={actionsFor(service)}
            />
          );
        })}
      </EntityList>
    );
  }

  if (viewFormat === "block") {
    return (
      <EntityList layout="block" resetKey={listKey}>
        {services.map((service, index) => {
          const stock = getServiceStockLabel(service);
          return (
            <EntityCard
              key={service.id}
              entityId={service.id}
              index={index}
              icon={<ServiceIcon service={service} />}
              actions={actionsFor(service)}
              title={service.name}
              titleText={service.name}
              footerLabel="Prix unitaire HT"
              footerValue={formatCurrency(service.unitPrice)}
            >
              <EntityCardLine icon={<Tag />} title={service.category || undefined}>{service.category || "Non classé"}</EntityCardLine>
              <EntityCardLine icon={<Boxes />}>{stock ? `En stock : ${stock}` : "Sans suivi de stock"}</EntityCardLine>
              <EntityCardLine icon={<FileText />} title={service.description || undefined}>{service.description || "Aucune description"}</EntityCardLine>
            </EntityCard>
          );
        })}
      </EntityList>
    );
  }

  return (
    <DataTable>
      <DataTableHead>
        <DataTableRow>
          <DataTableHeaderCell>Service</DataTableHeaderCell>
          <DataTableHeaderCell>Catégorie</DataTableHeaderCell>
          <DataTableHeaderCell className="hidden 2xl:table-cell">Description</DataTableHeaderCell>
          <DataTableHeaderCell align="right">En stock</DataTableHeaderCell>
          <DataTableHeaderCell align="right">Prix unitaire HT</DataTableHeaderCell>
          <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
        </DataTableRow>
      </DataTableHead>
      <DataTableBody>
        {services.map((service) => (
          <DataTableRow key={service.id} data-entity-id={service.id}>
            <DataTableCell className="w-full max-w-[240px]">
              <div className="flex items-center gap-3 min-w-0">
                <ServiceIcon service={service} size="sm" />
                <span className="truncate font-medium text-foreground" title={service.name}>{service.name}</span>
              </div>
            </DataTableCell>
            <DataTableCell className="max-w-[190px]">
              <StatusBadge variant="neutral" label={service.category || "Non classé"} className="max-w-full truncate" />
            </DataTableCell>
            <DataTableCell className="hidden 2xl:table-cell max-w-[280px] text-muted-foreground">
              <span className="block truncate" title={service.description || undefined}>{service.description || "—"}</span>
            </DataTableCell>
            <DataTableCell className="text-right whitespace-nowrap tabular-nums">{getServiceStockLabel(service) ?? "—"}</DataTableCell>
            <AmountCell amount={service.unitPrice} />
            <ActionsCell>{actionsFor(service)}</ActionsCell>
          </DataTableRow>
        ))}
      </DataTableBody>
    </DataTable>
  );
}
