"use client";

import * as React from "react";
import { Boxes, Briefcase, FileText, Info, MoreHorizontal, PackageSearch, Pencil, Trash2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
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
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { formatCurrency, formatNumberOnly } from "@/lib/utils";
import type { Service, User } from "@/lib/store";
import { dispatchCommandNavigation } from "@/lib/command-navigation";
import { formatStockQuantity, getStockItemName } from "@/lib/utils/stock-item";
import { Permissions } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard";
import { StockLevelBadge } from "@/components/features/common/StockLevel";
import { ServiceIcon, categoryOf, isTrackedService } from "./ServiceIcon";

export { ServiceIcon, categoryOf, isTrackedService } from "./ServiceIcon";

/** Actions proposées sur un service, communes à la liste et à l'aperçu. */
export interface ServiceHandlers {
  onViewDetails: (service: Service) => void;
  onEdit: (service: Service) => void;
  onDelete: (service: Service) => void;
}

interface ServiceViewsProps extends ServiceHandlers {
  services: Service[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  isFiltered: boolean;
  onResetFilters: () => void;
  /** Service montré dans l'aperçu voisin. */
  selectedId?: string;
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche. */
  onOpen?: (service: Service) => void;
  onOpenCreate: () => void;
}

/** « 12 unités », ou `null` pour une prestation sans stock. */
export function getServiceStockLabel(service: Service): string | null {
  return isTrackedService(service) ? formatStockQuantity(Number(service.stockQuantity) || 0, service.unit) : null;
}

/** Montre l'article dans la gestion de stock, où s'enregistrent les entrées et les sorties. */
export const openInStock = (service: Service) => dispatchCommandNavigation(undefined, "stock", getStockItemName(service));

/** Menu « … » d'un service. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function ServiceActionsMenu({ service, user, onViewDetails, onEdit, onDelete, look = "ghost" }: ServiceHandlers & { service: Service; user: User | null; look?: "ghost" | "outline" }) {
  const canManage = Permissions.manageCatalog(user?.role);
  const after = (action: () => void) => () => setTimeout(action, 0);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={look} size={look === "ghost" ? "icon-sm" : "icon"} className={look === "ghost" ? "text-muted-foreground" : undefined}>
          <MoreHorizontal />
          <span className="sr-only">Actions du service {service.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={after(() => onViewDetails(service))}>
          <Info /> Voir les détails
        </DropdownMenuItem>
        {isTrackedService(service) && (
          <DropdownMenuItem onClick={after(() => openInStock(service))}>
            <PackageSearch /> Ouvrir dans le stock
          </DropdownMenuItem>
        )}
        {canManage && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={after(() => onEdit(service))}>
              <Pencil /> Modifier
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={after(() => onDelete(service))}>
              <Trash2 /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function ServiceViews({
  services,
  viewFormat,
  user,
  isFiltered,
  onResetFilters,
  selectedId,
  onOpen,
  onOpenCreate,
  ...handlers
}: ServiceViewsProps) {
  const open = onOpen ?? handlers.onViewDetails;
  const actionsOf = (service: Service) => <ServiceActionsMenu service={service} user={user} {...handlers} />;
  const listKey = services[0]?.id ?? "vide";

  if (services.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <ListEmptyState
          icon={Briefcase}
          illustration="outils"
          title="Aucun service"
          isFiltered={isFiltered}
          description="Le catalogue est vide. Enregistrez vos prestations et vos articles pour les choisir dans les devis et les factures."
          onReset={onResetFilters}
          createLabel="Nouveau service"
          onCreate={Permissions.manageCatalog(user?.role) ? onOpenCreate : undefined}
        />
      </div>
    );
  }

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
              icon={<ServiceIcon service={service} className="size-[42px]" />}
              title={service.name}
              badge={isTrackedService(service) ? <StockLevelBadge item={service} /> : undefined}
              subtitle={[categoryOf(service), stock && `${stock} en stock`, service.description].filter(Boolean).join(", ")}
              valueLabel="Prix unitaire HT"
              value={formatCurrency(service.unitPrice)}
              actions={actionsOf(service)}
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
              icon={<ServiceIcon service={service} className="size-[42px]" />}
              badge={isTrackedService(service) ? <StockLevelBadge item={service} /> : undefined}
              actions={actionsOf(service)}
              title={service.name}
              titleText={service.name}
              footerLabel="Prix unitaire HT"
              footerValue={formatCurrency(service.unitPrice)}
            >
              <p className="truncate" title={categoryOf(service)}>{categoryOf(service)}</p>
              <EntityCardLine icon={<Boxes />}>{stock ? `${stock} en stock` : "Sans suivi de stock"}</EntityCardLine>
              <EntityCardLine icon={<FileText />} title={service.description || undefined}>{service.description || "Aucune description"}</EntityCardLine>
            </EntityCard>
          );
        })}
      </EntityList>
    );
  }

  return (
    <DataTable variant="list" aria-label="Services">
      <DataTableHead>
        <DataTableRow>
          <DataTableHeaderCell>Service</DataTableHeaderCell>
          <DataTableHeaderCell className="@max-[539px]/tableau:hidden">Stock</DataTableHeaderCell>
          <DataTableHeaderCell align="right">Prix unitaire HT</DataTableHeaderCell>
          <DataTableHeaderCell className="w-px @min-[940px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
        </DataTableRow>
      </DataTableHead>
      <DataTableBody onKeyDown={moveBetweenRows}>
        {services.map((service) => (
          <DataTableRow key={service.id} data-entity-id={service.id} selected={service.id === selectedId}>
            <LeadCell
              media={<ServiceIcon service={service} className="size-10" />}
              title={service.name}
              titleText={service.name}
              subtitle={categoryOf(service)}
              selected={service.id === selectedId}
              onOpen={() => open(service)}
            />
            <DataTableCell className="py-2 whitespace-nowrap @max-[539px]/tableau:hidden">
              {isTrackedService(service) ? (
                <span className="flex items-center gap-2.5">
                  <StockLevelBadge item={service} />
                  <span className="text-muted-foreground tabular-nums">{getServiceStockLabel(service)}</span>
                </span>
              ) : (
                <span className="font-normal text-muted-foreground">Prestation</span>
              )}
            </DataTableCell>
            <AmountCell data-end="">{formatNumberOnly(service.unitPrice)}</AmountCell>
            <ActionsCell className="@min-[940px]/liste:hidden">{actionsOf(service)}</ActionsCell>
          </DataTableRow>
        ))}
      </DataTableBody>
    </DataTable>
  );
}
