"use client";

import * as React from "react";
import { FilePenLine, Mail, MapPin, MoreHorizontal, Pencil, Phone, Power, ReceiptText, Trash2, UserRound, Users } from "lucide-react";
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
  DateCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { cn, formatCurrency, formatNumberOnly, getLocalTodayIso } from "@/lib/utils";
import type { Client, User } from "@/lib/store";
import { EMPTY_CLIENT_BALANCE, type ClientBalance } from "@/lib/utils/client-balance";
import { isInactiveClient } from "@/lib/utils/client-file";
import { formatDayInWords } from "@/lib/utils/date-time";
import { startDocumentFor } from "@/lib/utils/document-prefill";
import { Permissions } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard";
import { ClientAvatar, ClientStateBadge } from "./ClientStateBadge";

export { ClientAvatar } from "./ClientStateBadge";
export { isInactiveClient } from "@/lib/utils/client-file";

/** Actions proposées sur un client, communes à la liste, à l'aperçu et à la fiche. */
export interface ClientHandlers {
  onViewDetails: (client: Client) => void;
  onEdit: (client: Client) => void;
  onToggleStatus?: (client: Client) => void;
  onDelete: (client: Client) => void;
}

interface ClientViewsProps extends ClientHandlers {
  clients: Client[];
  viewFormat: "table" | "horizontal" | "block";
  /** Facturé, payé et reste dû par client (lib/utils/client-balance.ts). */
  balances: Map<string, ClientBalance>;
  user: User | null;
  isFiltered: boolean;
  onResetFilters: () => void;
  /** Client montré dans l'aperçu voisin. */
  selectedId?: string;
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche. */
  onOpen?: (client: Client) => void;
  onOpenAdd: () => void;
}

/** Ce que la personne peut faire pour ce client. Un client inactif garde son historique mais ne se facture plus. */
export function clientRights(client: Client, user: User | null) {
  const active = !isInactiveClient(client);
  return {
    canInvoice: active && Permissions.createInvoice(user?.role),
    canQuote: active && Permissions.createQuote(user?.role),
    canEdit: Permissions.manageClients(user?.role),
    canDelete: Permissions.deleteClient(user?.role),
  };
}

interface ClientActionsMenuProps extends Omit<ClientHandlers, "onViewDetails"> {
  client: Client;
  user: User | null;
  /** Absent sur la fiche elle-même. */
  onViewDetails?: (client: Client) => void;
  /** Bouton encadré dans l'aperçu, en verre sur la photo de la fiche, discret dans la liste. */
  look?: "ghost" | "outline" | "glass";
}

/** Menu « … » d'un client. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function ClientActionsMenu({ client, user, onViewDetails, onEdit, onToggleStatus, onDelete, look = "ghost" }: ClientActionsMenuProps) {
  const rights = clientRights(client, user);
  const after = (action: () => void) => () => setTimeout(action, 0);
  // Sur la fiche, « Facturer ce client » est déjà un bouton.
  const creates = onViewDetails ? rights.canInvoice || rights.canQuote : rights.canQuote;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={look} size={look === "ghost" ? "icon-sm" : "icon"} className={look === "ghost" ? "text-muted-foreground" : undefined}>
          <MoreHorizontal />
          <span className="sr-only">Actions du client {client.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {onViewDetails && (
          <DropdownMenuItem onClick={after(() => onViewDetails(client))}>
            <UserRound /> Ouvrir la fiche
          </DropdownMenuItem>
        )}
        {onViewDetails && rights.canInvoice && (
          <DropdownMenuItem onClick={after(() => startDocumentFor(client, "invoice"))}>
            <ReceiptText /> Facturer ce client
          </DropdownMenuItem>
        )}
        {rights.canQuote && (
          <DropdownMenuItem onClick={after(() => startDocumentFor(client, "quote"))}>
            <FilePenLine /> Établir un devis
          </DropdownMenuItem>
        )}
        {rights.canEdit && (
          <>
            {(onViewDetails || creates) && <DropdownMenuSeparator />}
            <DropdownMenuItem onClick={after(() => onEdit(client))}>
              <Pencil /> Modifier
            </DropdownMenuItem>
            {onToggleStatus && (
              <DropdownMenuItem onClick={after(() => onToggleStatus(client))}>
                <Power /> {isInactiveClient(client) ? "Réactiver" : "Désactiver"}
              </DropdownMenuItem>
            )}
          </>
        )}
        {rights.canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={after(() => onDelete(client))}>
              <Trash2 /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const contactOf = (client: Client) => [client.phone, client.email].filter(Boolean).join(", ") || "Aucune coordonnée";

export function ClientViews({
  clients,
  viewFormat,
  balances,
  user,
  isFiltered,
  onResetFilters,
  selectedId,
  onOpen,
  onOpenAdd,
  ...handlers
}: ClientViewsProps) {
  const balanceOf = (client: Client) => balances.get(client.id) ?? EMPTY_CLIENT_BALANCE;
  const todayIso = getLocalTodayIso();
  const open = onOpen ?? handlers.onViewDetails;
  const actionsOf = (client: Client) => <ClientActionsMenu client={client} user={user} {...handlers} />;
  const listKey = clients[0]?.id ?? "vide";

  if (clients.length === 0) {
    return (
      <div className="flex-1 min-h-0 overflow-y-auto">
        <ListEmptyState
          icon={Users}
          illustration="boutique"
          title="Aucun client"
          isFiltered={isFiltered}
          description="Aucun client enregistré pour le moment. Ajoutez votre premier client pour créer un devis ou une facture."
          onReset={onResetFilters}
          createLabel="Nouveau client"
          onCreate={Permissions.manageClients(user?.role) ? onOpenAdd : undefined}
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
            icon={<ClientAvatar client={client} />}
            title={client.name}
            badge={<ClientStateBadge client={client} balance={balanceOf(client)} />}
            subtitle={contactOf(client)}
            valueLabel="Reste à payer"
            value={formatCurrency(balanceOf(client).remaining)}
            actions={actionsOf(client)}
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
              icon={<ClientAvatar client={client} />}
              badge={<ClientStateBadge client={client} balance={balance} />}
              actions={actionsOf(client)}
              title={client.name}
              titleText={client.name}
              footerLabel="Facturé TTC"
              footerValue={formatCurrency(balance.invoiced)}
              footerExtra={
                balance.remaining > 0 ? (
                  <p className="mt-1 text-xs text-muted-foreground tabular-nums">Reste à payer&nbsp;: {formatCurrency(balance.remaining)}</p>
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
    <DataTable variant="list" aria-label="Clients">
      <DataTableHead>
        <DataTableRow>
          <DataTableHeaderCell>Client</DataTableHeaderCell>
          <DataTableHeaderCell className="@max-[619px]/tableau:hidden">Dernière facture</DataTableHeaderCell>
          <DataTableHeaderCell>État</DataTableHeaderCell>
          <DataTableHeaderCell align="right">Reste à payer</DataTableHeaderCell>
          <DataTableHeaderCell className="w-px @min-[940px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
        </DataTableRow>
      </DataTableHead>
      <DataTableBody onKeyDown={moveBetweenRows}>
        {clients.map((client) => {
          const balance = balanceOf(client);
          return (
            <DataTableRow key={client.id} data-entity-id={client.id} selected={client.id === selectedId}>
              <LeadCell
                media={<ClientAvatar client={client} className="size-10" />}
                title={client.name}
                titleText={client.name}
                subtitle={contactOf(client)}
                selected={client.id === selectedId}
                onOpen={() => open(client)}
              />
              <DateCell className="@max-[619px]/tableau:hidden">{formatDayInWords(balance.lastInvoiceOn, todayIso)}</DateCell>
              <DataTableCell className="py-2 whitespace-nowrap">
                <ClientStateBadge client={client} balance={balance} />
              </DataTableCell>
              <AmountCell data-end="" className={cn(balance.remaining === 0 && "font-medium text-muted-foreground")}>
                {formatNumberOnly(balance.remaining)}
              </AmountCell>
              <ActionsCell className="@min-[940px]/liste:hidden">{actionsOf(client)}</ActionsCell>
            </DataTableRow>
          );
        })}
      </DataTableBody>
    </DataTable>
  );
}
