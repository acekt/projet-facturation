"use client";

import * as React from "react";
import {
  FileText,
  MoreHorizontal,
  Download,
  Trash2,
  Pencil,
  Eye,
  Info,
  CalendarDays,
  Send,
  HandCoins,
  Undo2,
  Ban,
} from "lucide-react";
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
import type { Invoice, User, CreditNote } from "@/lib/store";
import { Permissions, isDocumentOwner } from "@/lib/permissions";
import { formatDayInWords } from "@/lib/utils/date-time";
import { getInvoicePaymentSummary, type InvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityList, EntityRow } from "@/components/features/common/EntityCard";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";

/** Actions proposées sur une facture, communes à la liste et à l'aperçu. */
export interface InvoiceHandlers {
  onViewDetails: (invoice: Invoice) => void;
  onPreview: (invoice: Invoice) => void;
  onDownloadPDF: (invoice: Invoice) => void;
  onEdit: (id: string) => void;
  onRecordPayment: (invoice: Invoice) => void;
  onEmitCreditNote?: (invoice: Invoice) => void;
  onCancel: (invoice: Invoice) => void;
  onDelete: (id: string) => void;
}

interface InvoiceViewsProps extends InvoiceHandlers {
  invoices: Invoice[];
  creditNotes?: CreditNote[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  searchQuery: string;
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser au lieu de créer une facture. */
  isFiltered?: boolean;
  onResetFilters?: () => void;
  isDownloading: string | null;
  /** Facture montrée dans l'aperçu voisin. */
  selectedId?: string;
  /** Clic sur une ligne : l'aperçu s'il est affiché, sinon la fiche. */
  onOpen?: (invoice: Invoice) => void;
  onCreateInvoice: () => void;
}

/** Badge de paiement d'une facture (utilisé aussi par la fiche). */
export function getPaymentBadge(invoice: Invoice, creditNotes?: CreditNote[]) {
  return <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />;
}

/**
 * Ce que la personne peut faire sur cette facture. Droits lus dans lib/permissions.ts, identiques au serveur ; « agir sur
 * les siens » suit la même règle d'auteur (isDocumentOwner : jamais vrai sans identifiant, ADR-0101).
 */
export function invoiceRights(invoice: Invoice, summary: InvoicePaymentSummary, user: User | null, canEmitCreditNote: boolean) {
  const isOwn = isDocumentOwner(invoice.created_by, user?.id);
  const isDraft = summary.kind === "draft";
  const status = String(invoice.status || "").toUpperCase();
  const isCancelled = status === "CANCELLED" || status === "ANNULEE";
  const isIssued = !isDraft && !isCancelled;
  return {
    /** Un brouillon n'est pas émis et une facture annulée n'est plus due : on ne les envoie pas au client. */
    canShare: isIssued,
    canEditDraft: isDraft && Permissions.editDraftInvoice(user?.role, isOwn),
    /** Encaissement : tout membre de l'équipe, quel que soit l'auteur de la facture (décision du 2026-11-24). */
    canPay: isIssued && summary.remaining > 0 && Permissions.recordPayment(user?.role),
    canCredit: isIssued && canEmitCreditNote && Permissions.issueCreditNote(user?.role, isOwn),
    /** Une facture qui porte un paiement ou un avoir ne s'annule plus : elle se corrige par avoir. */
    canCancel: isIssued && summary.paid === 0 && summary.credited === 0 && status !== "PAID" && status !== "PAYEE" && Permissions.cancelIssuedInvoice(user?.role),
    canDelete: isDraft && Permissions.deleteDraftInvoice(user?.role, isOwn),
  };
}

interface InvoiceActionsMenuProps extends InvoiceHandlers {
  invoice: Invoice;
  creditNotes?: CreditNote[];
  user: User | null;
  isDownloading: string | null;
  onShare: (invoice: Invoice) => void;
  /** Bouton encadré dans l'aperçu, discret dans la liste. */
  look?: "ghost" | "outline";
}

/** Menu « … » d'une facture. Chaque action part après la fermeture du menu, sinon la fenêtre ouverte perd le focus. */
export function InvoiceActionsMenu({ invoice, creditNotes, user, isDownloading, onShare, look = "ghost", ...on }: InvoiceActionsMenuProps) {
  const summary = getInvoicePaymentSummary(invoice, creditNotes);
  const rights = invoiceRights(invoice, summary, user, Boolean(on.onEmitCreditNote));
  const after = (action: () => void) => () => setTimeout(action, 0);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={look} size={look === "outline" ? "icon" : "icon-sm"} className={look === "ghost" ? "text-muted-foreground" : undefined}>
          <MoreHorizontal />
          <span className="sr-only">Actions de la facture {invoice.number}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem onClick={after(() => on.onViewDetails(invoice))}>
          <Info /> Voir les détails
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onPreview(invoice))}>
          <Eye /> Aperçu du document (A4)
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(() => on.onDownloadPDF(invoice))} disabled={isDownloading === invoice.id}>
          <Download /> {isDownloading === invoice.id ? "Génération…" : "Télécharger PDF"}
        </DropdownMenuItem>
        {rights.canShare && (
          <DropdownMenuItem onClick={after(() => onShare(invoice))}>
            <Send /> Envoyer au client
          </DropdownMenuItem>
        )}

        {(rights.canEditDraft || rights.canPay || rights.canCredit) && <DropdownMenuSeparator />}
        {rights.canEditDraft && (
          <DropdownMenuItem onClick={after(() => on.onEdit(invoice.id))}>
            <Pencil /> Modifier le brouillon
          </DropdownMenuItem>
        )}
        {rights.canPay && (
          <DropdownMenuItem onClick={after(() => on.onRecordPayment(invoice))}>
            <HandCoins className="text-turquoise-ink" /> Enregistrer un règlement
          </DropdownMenuItem>
        )}
        {rights.canCredit && (
          <DropdownMenuItem onClick={after(() => on.onEmitCreditNote?.(invoice))}>
            <Undo2 /> Émettre un avoir
          </DropdownMenuItem>
        )}

        {(rights.canCancel || rights.canDelete) && <DropdownMenuSeparator />}
        {rights.canCancel && (
          <DropdownMenuItem variant="destructive" onClick={after(() => on.onCancel(invoice))}>
            <Ban /> Annuler la facture
          </DropdownMenuItem>
        )}
        {rights.canDelete && (
          <DropdownMenuItem variant="destructive" onClick={after(() => on.onDelete(invoice.id))}>
            <Trash2 /> Supprimer
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function InvoiceViews({
  invoices,
  creditNotes,
  viewFormat,
  user,
  searchQuery,
  isFiltered = Boolean(searchQuery),
  onResetFilters,
  isDownloading,
  selectedId,
  onOpen,
  onCreateInvoice,
  ...handlers
}: InvoiceViewsProps) {
  const [sharingInvoice, setSharingInvoice] = React.useState<Invoice | null>(null);
  const canCreate = Permissions.createInvoice(user?.role);
  const todayIso = getLocalTodayIso();
  const open = onOpen ?? handlers.onViewDetails;

  const actionsOf = (invoice: Invoice) => (
    <InvoiceActionsMenu invoice={invoice} creditNotes={creditNotes} user={user} isDownloading={isDownloading} onShare={setSharingInvoice} {...handlers} />
  );
  // Un brouillon ne porte qu'une référence interne (« BRO-13CB… ») : son numéro n'existe pas encore.
  const numberOf = (invoice: Invoice) =>
    getInvoicePaymentSummary(invoice, creditNotes).kind === "draft" ? "Sans numéro" : displayDocumentNumber(invoice.number);

  const listKey = invoices[0]?.id ?? "vide";

  return (
    <>
      {invoices.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto">
          <ListEmptyState
            icon={FileText}
            illustration="facture"
            title="Aucune facture"
            isFiltered={isFiltered}
            description="Aucune facture enregistrée pour le moment. Créez-en une ou convertissez un devis validé."
            onReset={onResetFilters}
            createLabel="Nouvelle facture"
            onCreate={canCreate ? onCreateInvoice : undefined}
          />
        </div>
      ) : viewFormat === "horizontal" ? (
        <EntityList layout="horizontal" resetKey={listKey}>
          {invoices.map((invoice, index) => (
            <EntityRow
              key={invoice.id}
              entityId={invoice.id}
              index={index}
              icon={<InitialsAvatar name={invoice.clientName} />}
              title={invoice.clientName || "Sans client"}
              badge={<InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />}
              subtitle={`${numberOf(invoice)}, émise le ${formatDate(invoice.date)}`}
              valueLabel="Total TTC"
              value={formatCurrency(invoice.total)}
              actions={actionsOf(invoice)}
            />
          ))}
        </EntityList>
      ) : viewFormat === "block" ? (
        <EntityList layout="block" resetKey={listKey}>
          {invoices.map((invoice, index) => {
            const summary = getInvoicePaymentSummary(invoice, creditNotes);
            return (
              <EntityCard
                key={invoice.id}
                entityId={invoice.id}
                index={index}
                icon={<InitialsAvatar name={invoice.clientName} />}
                badge={<InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />}
                actions={actionsOf(invoice)}
                title={invoice.clientName || "Sans client"}
                titleText={invoice.clientName}
                footerLabel="Total TTC"
                footerValue={formatCurrency(invoice.total)}
                footerExtra={
                  summary.kind === "partial" ? (
                    <div className="mt-2">
                      <div className="mb-1 flex justify-between text-xs text-muted-foreground tabular-nums">
                        <span>Réglé à {summary.progress}&nbsp;%</span>
                        <span>Reste {formatCurrency(summary.remaining)}</span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-full bg-turquoise-soft">
                        <div className="h-full rounded-full bg-turquoise" style={{ width: `${summary.progress}%` }} />
                      </div>
                    </div>
                  ) : undefined
                }
              >
                <p className="truncate tabular-nums" title={invoice.number}>{numberOf(invoice)}</p>
                <EntityCardLine icon={<CalendarDays />}>
                  <span className="tabular-nums">Émise le {formatDate(invoice.date)}</span>
                </EntityCardLine>
              </EntityCard>
            );
          })}
        </EntityList>
      ) : (
        <DataTable variant="list" aria-label="Factures">
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell className="@max-[559px]/tableau:hidden">Émise le</DataTableHeaderCell>
              <DataTableHeaderCell>État</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Montant TTC</DataTableHeaderCell>
              <DataTableHeaderCell className="w-px @min-[850px]/liste:hidden"><span className="sr-only">Actions</span></DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody onKeyDown={moveBetweenRows}>
            {invoices.map((invoice) => {
              const day = formatDayInWords(invoice.date, todayIso);
              return (
                <DataTableRow key={invoice.id} data-entity-id={invoice.id} selected={invoice.id === selectedId}>
                  <LeadCell
                    media={<InitialsAvatar name={invoice.clientName} className="size-10" />}
                    title={invoice.clientName || "Sans client"}
                    titleText={invoice.clientName}
                    subtitle={
                      <>
                        {numberOf(invoice)}
                        <span className="@min-[560px]/tableau:hidden">, {day}</span>
                        {invoice.subject && <span className="@max-[809px]/tableau:hidden">, {invoice.subject}</span>}
                      </>
                    }
                    selected={invoice.id === selectedId}
                    onOpen={() => open(invoice)}
                  />
                  <DateCell className="@max-[559px]/tableau:hidden">{day}</DateCell>
                  <DataTableCell className="py-0.5 whitespace-nowrap">
                    <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} showRemaining />
                  </DataTableCell>
                  <AmountCell data-end="">{formatNumberOnly(invoice.total)}</AmountCell>
                  <ActionsCell className="@min-[850px]/liste:hidden">{actionsOf(invoice)}</ActionsCell>
                </DataTableRow>
              );
            })}
          </DataTableBody>
        </DataTable>
      )}
      {sharingInvoice && (
        <ShareDocumentModal
          open={!!sharingInvoice}
          onOpenChange={(isOpen) => !isOpen && setSharingInvoice(null)}
          document={sharingInvoice}
          type="invoice"
        />
      )}
    </>
  );
}
