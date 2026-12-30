"use client";

import * as React from "react";
import { CalendarDays, Download, Eye, FileCheck2, FileText, Hourglass, Info, MoreHorizontal, Pencil, Send, Trash2, XCircle } from "lucide-react";
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal";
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
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { formatCurrency, formatDate, formatNumberOnly, getLocalTodayIso } from "@/lib/utils";
import type { Quote, User } from "@/lib/store";
import { formatDayInWords } from "@/lib/utils/date-time";
import { quoteState, quoteStatusFilter } from "@/lib/utils/document-status";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { Permissions, isDocumentOwner } from "@/lib/permissions";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard";
import { QuoteStatusBadge } from "./QuoteStatusBadge";

/** Actions proposées sur un devis, communes à la liste et à l'aperçu. */
export interface QuoteHandlers {
  onViewDetails: (quote: Quote) => void;
  onPreview: (quote: Quote) => void;
  onDownloadPDF: (quote: Quote) => void;
  onEdit: (quoteId: string) => void;
  onConvertToInvoice: (quoteId: string) => void;
  onDelete: (quoteId: string) => void;
  /** Mission 09, lot 2 : marquer le devis envoyé ou refusé (absent = action non proposée). */
  onChangeStatus?: (quoteId: string, status: "ENVOYE" | "REFUSE") => void;
}

interface QuoteViewsProps extends QuoteHandlers {
  quotes: Quote[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  searchQuery: string;
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser au lieu de créer un devis. */
  isFiltered?: boolean;
  onResetFilters?: () => void;
  isDownloading: string | null;
  /** Devis montré dans l'aperçu voisin. */
  selectedId?: string;
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche. */
  onOpen?: (quote: Quote) => void;
  onCreateQuote: () => void;
}

/**
 * Ce que la personne peut faire sur ce devis, mêmes règles que le serveur (lib/permissions.ts, ADR-0101). La suppression est
 * réservée à l'administrateur : l'écran la proposait aussi à l'auteur, que le serveur refusait.
 */
export function quoteRights(quote: Quote, user: User | null) {
  const kind = quoteStatusFilter(quote);
  // « Converti » et « Refusé » sont des états finals : modifier le devis ne permettrait ni de le relancer ni de le convertir.
  const canEdit = kind !== "CONVERTI" && kind !== "REFUSE" && Permissions.manageOwnQuote(user?.role, isDocumentOwner(quote.created_by, user?.id));
  const isPending = kind === "pending";
  return {
    canShare: kind !== "draft",
    canEdit,
    canConvert: canEdit && isPending,
    canMarkSent: canEdit && isPending && String(quote.status).toUpperCase() === "EN_ATTENTE",
    canMarkRefused: canEdit && isPending,
    canDelete: kind !== "CONVERTI" && Permissions.deleteQuote(user?.role),
  };
}

interface QuoteActionsMenuProps extends QuoteHandlers {
  quote: Quote;
  user: User | null;
  isDownloading: string | null;
  onShare: (quote: Quote) => void;
  /** Bouton encadré dans l'aperçu, discret dans la liste. */
  look?: "ghost" | "outline";
}

/** Menu « … » d'un devis. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function QuoteActionsMenu({ quote, user, isDownloading, onShare, look = "ghost", ...on }: QuoteActionsMenuProps) {
  const rights = quoteRights(quote, user);
  const after = (action: () => void) => () => setTimeout(action, 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={look} size={look === "outline" ? "icon" : "icon-sm"} className={look === "ghost" ? "text-muted-foreground" : undefined}>
          <MoreHorizontal />
          <span className="sr-only">Actions du devis {quote.number}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={after(() => on.onViewDetails(quote))}>
          <Info /> Voir les détails
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onPreview(quote))}>
          <Eye /> Aperçu du document (A4)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onDownloadPDF(quote))} disabled={isDownloading === quote.id}>
          <Download /> {isDownloading === quote.id ? "Génération…" : "Télécharger PDF"}
        </DropdownMenuItem>
        {rights.canShare && (
          <DropdownMenuItem onClick={after(() => onShare(quote))}>
            <Send /> Envoyer au client
          </DropdownMenuItem>
        )}

        {rights.canEdit && <DropdownMenuSeparator />}
        {rights.canEdit && (
          <DropdownMenuItem onClick={after(() => on.onEdit(quote.id))}>
            <Pencil /> Modifier le devis
          </DropdownMenuItem>
        )}
        {rights.canConvert && (
          <DropdownMenuItem onClick={after(() => on.onConvertToInvoice(quote.id))}>
            <FileCheck2 className="text-turquoise-ink" /> Convertir en facture
          </DropdownMenuItem>
        )}
        {rights.canMarkSent && on.onChangeStatus && (
          <DropdownMenuItem onClick={after(() => on.onChangeStatus?.(quote.id, "ENVOYE"))}>
            <Send /> Marquer comme envoyé
          </DropdownMenuItem>
        )}
        {rights.canMarkRefused && on.onChangeStatus && (
          <DropdownMenuItem onClick={after(() => on.onChangeStatus?.(quote.id, "REFUSE"))}>
            <XCircle /> Marquer comme refusé
          </DropdownMenuItem>
        )}

        {rights.canDelete && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={after(() => on.onDelete(quote.id))}>
              <Trash2 /> Supprimer
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function QuoteViews({
  quotes,
  viewFormat,
  user,
  searchQuery,
  isFiltered = Boolean(searchQuery),
  onResetFilters,
  isDownloading,
  selectedId,
  onOpen,
  onCreateQuote,
  ...handlers
}: QuoteViewsProps) {
  const [sharingQuote, setSharingQuote] = React.useState<Quote | null>(null);
  const canCreate = Permissions.createQuote(user?.role);
  const todayIso = getLocalTodayIso();
  const open = onOpen ?? handlers.onViewDetails;

  const actionsOf = (quote: Quote) => (
    <QuoteActionsMenu quote={quote} user={user} isDownloading={isDownloading} onShare={setSharingQuote} {...handlers} />
  );

  const listKey = quotes[0]?.id ?? "vide";

  return (
    <>
      {quotes.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ListEmptyState
            icon={FileText}
            illustration="avion"
            title="Aucun devis"
            isFiltered={isFiltered}
            description="Aucun devis enregistré pour le moment. Créez votre premier devis pour commencer."
            onReset={onResetFilters}
            createLabel="Nouveau devis"
            onCreate={canCreate ? onCreateQuote : undefined}
          />
        </div>
      ) : viewFormat === "horizontal" ? (
        <EntityList layout="horizontal" resetKey={listKey}>
          {quotes.map((quote, index) => (
            <EntityRow
              key={quote.id}
              entityId={quote.id}
              index={index}
              icon={<InitialsAvatar name={quote.clientName} />}
              title={quote.clientName || "Sans client"}
              badge={<QuoteStatusBadge quote={quote} />}
              subtitle={`${displayDocumentNumber(quote.number)}, établi le ${formatDate(quote.date)}`}
              valueLabel="Total TTC"
              value={formatCurrency(quote.total)}
              actions={actionsOf(quote)}
            />
          ))}
        </EntityList>
      ) : viewFormat === "block" ? (
        <EntityList layout="block" resetKey={listKey}>
          {quotes.map((quote, index) => {
            const { validity } = quoteState(quote, todayIso);
            return (
              <EntityCard
                key={quote.id}
                entityId={quote.id}
                index={index}
                icon={<InitialsAvatar name={quote.clientName} />}
                badge={<QuoteStatusBadge quote={quote} />}
                actions={actionsOf(quote)}
                title={quote.clientName || "Sans client"}
                titleText={quote.clientName}
                footerLabel="Total TTC"
                footerValue={formatCurrency(quote.total)}
              >
                <p className="truncate tabular-nums" title={quote.number}>{displayDocumentNumber(quote.number)}</p>
                <EntityCardLine icon={<CalendarDays />}>
                  <span className="tabular-nums">Établi le {formatDate(quote.date)}</span>
                </EntityCardLine>
                {validity && <EntityCardLine icon={<Hourglass />}>{validity}</EntityCardLine>}
              </EntityCard>
            );
          })}
        </EntityList>
      ) : (
        <DataTable variant="list" aria-label="Devis">
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell className="@max-[559px]/tableau:hidden">Établi le</DataTableHeaderCell>
              <DataTableHeaderCell>État</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Montant TTC</DataTableHeaderCell>
              <DataTableHeaderCell className="w-px @min-[850px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody onKeyDown={moveBetweenRows}>
            {quotes.map((quote) => {
              const day = formatDayInWords(quote.date, todayIso);
              return (
                <DataTableRow key={quote.id} data-entity-id={quote.id} selected={quote.id === selectedId}>
                  <LeadCell
                    media={<InitialsAvatar name={quote.clientName} className="size-10" />}
                    title={quote.clientName || "Sans client"}
                    titleText={quote.clientName}
                    subtitle={
                      <>
                        {displayDocumentNumber(quote.number)}
                        <span className="@min-[560px]/tableau:hidden">, {day}</span>
                        {quote.subject && <span className="@max-[809px]/tableau:hidden">, {quote.subject}</span>}
                      </>
                    }
                    selected={quote.id === selectedId}
                    onOpen={() => open(quote)}
                  />
                  <DateCell className="@max-[559px]/tableau:hidden">{day}</DateCell>
                  <DataTableCell className="py-0.5 whitespace-nowrap">
                    <QuoteStatusBadge quote={quote} showValidity />
                  </DataTableCell>
                  <AmountCell data-end="">{formatNumberOnly(quote.total)}</AmountCell>
                  <ActionsCell className="@min-[850px]/liste:hidden">{actionsOf(quote)}</ActionsCell>
                </DataTableRow>
              );
            })}
          </DataTableBody>
        </DataTable>
      )}
      {sharingQuote && (
        <ShareDocumentModal
          open={!!sharingQuote}
          onOpenChange={(isOpen) => !isOpen && setSharingQuote(null)}
          document={sharingQuote}
          type="quote"
        />
      )}
    </>
  );
}
