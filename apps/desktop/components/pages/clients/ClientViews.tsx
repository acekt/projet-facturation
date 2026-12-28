"use client";

import * as React from "react";
import { MoreVertical, Edit2, Trash2, Users, Mail, Phone, MapPin, Info, Power } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar";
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
import { formatCurrency, getInitials, cn } from "@/lib/utils";
import type { Client, User } from "@/lib/store";
import { EMPTY_CLIENT_BALANCE, type ClientBalance } from "@/lib/utils/client-balance";
import { Permissions } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard";

interface ClientViewsProps {
  clients: Client[];
  viewFormat: "table" | "horizontal" | "block";
  /** Facturé, payé et reste dû par client (lib/utils/client-balance.ts). */
  balances: Map<string, ClientBalance>;
  user: User | null;
  isFiltered: boolean;
  onResetFilters: () => void;
  onViewDetails: (client: Client) => void;
  onEdit: (client: Client) => void;
  onToggleStatus?: (client: Client) => void;
  onDelete: (client: Client) => void;
  onOpenAdd: () => void;
}

export function isInactiveClient(client: Pick<Client, "status">): boolean {
  return ["inactive", "inactif"].includes(String(client.status || "").trim().toLowerCase());
}

export function ClientAvatar({ client, size = "sm" }: { client: Client; size?: "sm" | "md" | "lg" }) {
  const inactive = isInactiveClient(client);
  return (
    <Avatar className={cn("shrink-0", size === "sm" ? "w-8 h-8" : size === "md" ? "w-10 h-10" : "w-12 h-12")}>
      <AvatarFallback
        className={cn(
          "font-semibold",
          size === "sm" ? "text-xs" : size === "md" ? "text-sm" : "text-base",
          inactive ? "bg-muted text-muted-foreground" : "bg-primary text-primary-foreground"
        )}
      >
        {getInitials(client.name)}
      </AvatarFallback>
    </Avatar>
  );
}

export function ClientStatusBadge({ client }: { client: Client }) {
  const inactive = isInactiveClient(client);
  return <StatusBadge variant={inactive ? "inactive" : "active"} label={inactive ? "Inactif" : "Actif"} />;
}

export function ClientViews({
  clients,
  viewFormat,
  balances,
  user,
  isFiltered,
  onResetFilters,
  onViewDetails,
  onEdit,
  onToggleStatus,
  onDelete,
  onOpenAdd,
}: ClientViewsProps) {
  const canEdit = Permissions.manageClients(user?.role);
  const canDelete = Permissions.deleteClient(user?.role);
  const balanceOf = (client: Client) => balances.get(client.id) ?? EMPTY_CLIENT_BALANCE;

  const actionsFor = (client: Client) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer">
          <MoreVertical className="w-4 h-4" />
          <span className="sr-only">Actions du client {client.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 bg-card border-border shadow-lg p-1.5 rounded-xl">
        <DropdownMenuItem className="gap-2.5 cursor-pointer font-medium" onClick={() => setTimeout(() => onViewDetails(client), 0)}>
          <Info className="w-4 h-4 text-primary" /> Voir les détails
        </DropdownMenuItem>
        {canEdit && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onEdit(client), 0)}>
              <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier
            </DropdownMenuItem>
            {onToggleStatus && (
              <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onToggleStatus(client), 0)}>
                <Power className="w-4 h-4 text-muted-foreground" />
                {isInactiveClient(client) ? "Réactiver" : "Désactiver"}
              </DropdownMenuItem>
            )}
          </>
        )}
        {canDelete && (
          <>
            <DropdownMenuSeparator className="my-1 bg-border/60" />
            <DropdownMenuItem
              className="gap-2.5 cursor-pointer text-destructive focus:text-destructive"
              onClick={() => setTimeout(() => onDelete(client), 0)}
            >
              <Trash2 className="w-4 h-4 text-destructive" /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const listKey = clients[0]?.id ?? "vide";

  if (clients.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <ListEmptyState
          icon={Users}
          title="Aucun client"
          isFiltered={isFiltered}
          description="Aucun client enregistré pour le moment. Ajoutez votre premier client pour créer un devis ou une facture."
          onReset={onResetFilters}
          createLabel="Nouveau client"
          onCreate={canEdit ? onOpenAdd : undefined}
        />
      </div>
    );
  }

  if (viewFormat === "horizontal") {
    return (
      <EntityList layout="horizontal" resetKey={listKey}>
        {clients.map((client, index) => (
          <EntityRow
            key={client.id}
            entityId={client.id}
            index={index}
            icon={<ClientAvatar client={client} size="md" />}
            title={client.name}
            badge={<ClientStatusBadge client={client} />}
            subtitle={[client.phone, client.email].filter(Boolean).join(" · ") || "Aucune coordonnée"}
            valueLabel="Reste à payer"
            value={formatCurrency(balanceOf(client).remaining)}
            actions={actionsFor(client)}
          />
        ))}
      </EntityList>
    );
  }

  if (viewFormat === "block") {
    return (
      <EntityList layout="block" resetKey={listKey}>
        {clients.map((client, index) => {
          const balance = balanceOf(client);
          return (
            <EntityCard
              key={client.id}
              entityId={client.id}
              index={index}
              icon={<ClientAvatar client={client} size="md" />}
              badge={<ClientStatusBadge client={client} />}
              actions={actionsFor(client)}
              title={client.name}
              titleText={client.name}
              footerLabel="Facturé TTC"
              footerValue={formatCurrency(balance.invoiced)}
              footerExtra={
                balance.remaining > 0 ? (
                  <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">Reste à payer : {formatCurrency(balance.remaining)}</p>
                ) : undefined
              }
            >
              <EntityCardLine icon={<Phone />}>{client.phone || "Pas de téléphone"}</EntityCardLine>
              <EntityCardLine icon={<Mail />} title={client.email || undefined}>{client.email || "Pas d'e-mail"}</EntityCardLine>
              <EntityCardLine icon={<MapPin />} title={client.address || undefined}>{client.address || "Pas d'adresse"}</EntityCardLine>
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
          <DataTableHeaderCell>Client</DataTableHeaderCell>
          <DataTableHeaderCell>Téléphone</DataTableHeaderCell>
          <DataTableHeaderCell className="max-[1150px]:hidden">E-mail</DataTableHeaderCell>
          <DataTableHeaderCell>Statut</DataTableHeaderCell>
          <DataTableHeaderCell align="right">Reste à payer</DataTableHeaderCell>
          <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
        </DataTableRow>
      </DataTableHead>
      <DataTableBody>
        {clients.map((client) => (
          <DataTableRow key={client.id} data-entity-id={client.id}>
            <DataTableCell className="w-full max-w-[280px]">
              <div className="flex items-center gap-3 min-w-0">
                <ClientAvatar client={client} />
                <span className="truncate font-medium text-foreground" title={client.name}>{client.name}</span>
              </div>
            </DataTableCell>
            <DataTableCell className="whitespace-nowrap tabular-nums">{client.phone || "—"}</DataTableCell>
            <DataTableCell className="max-w-[240px] max-[1150px]:hidden">
              <span className="block truncate" title={client.email || undefined}>{client.email || "—"}</span>
            </DataTableCell>
            <DataTableCell className="whitespace-nowrap"><ClientStatusBadge client={client} /></DataTableCell>
            <AmountCell amount={balanceOf(client).remaining} />
            <ActionsCell>{actionsFor(client)}</ActionsCell>
          </DataTableRow>
        ))}
      </DataTableBody>
    </DataTable>
  );
}
