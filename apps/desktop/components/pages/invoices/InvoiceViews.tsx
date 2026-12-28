"use client";

import * as React from "react";
import {
  FileText,
  MoreVertical,
  Download,
  Trash2,
  Edit2,
  Eye,
  Info,
  Calendar,
  Send,
  CreditCard,
  RotateCcw,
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
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import type { Invoice, User, CreditNote } from "@/lib/store";
import { Permissions, isDocumentOwner } from "@/lib/permissions";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { ListEmptyState } from "@/components/features/common/ListPanel";
import { EntityCard, EntityCardLine, EntityIcon, EntityList, EntityRow } from "@/components/features/common/EntityCard";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";

interface InvoiceViewsProps {
  invoices: Invoice[];
  creditNotes?: CreditNote[];
  viewFormat: "table" | "horizontal" | "block";
  user: User | null;
  searchQuery: string;
  /** Recherche ou filtre actif : la liste vide propose de les réinitialiser au lieu de créer une facture. */
  isFiltered?: boolean;
  onResetFilters?: () => void;
  isDownloading: string | null;
  onViewDetails: (invoice: Invoice) => void;
  onPreview: (invoice: Invoice) => void;
  onDownloadPDF: (invoice: Invoice) => void;
  onEdit: (id: string) => void;
  onRecordPayment: (invoice: Invoice) => void;
  onEmitCreditNote?: (invoice: Invoice) => void;
  onCancel: (invoice: Invoice) => void;
  onDelete: (id: string) => void;
  onCreateInvoice: () => void;
}

/** Badge de paiement d'une facture (utilisé aussi par la fiche). */
export function getPaymentBadge(invoice: Invoice, creditNotes?: CreditNote[]) {
  return <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />;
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
  onViewDetails,
  onPreview,
  onDownloadPDF,
  onEdit,
  onRecordPayment,
  onEmitCreditNote,
  onCancel,
  onDelete,
  onCreateInvoice,
}: InvoiceViewsProps) {
  const [sharingInvoice, setSharingInvoice] = React.useState<Invoice | null>(null);
  const canCreate = Permissions.createInvoice(user?.role);

  // Lot L8 (ADR-0101) : « agir sur les siens ». E3 : chaque action lit SON droit (editDraftInvoice, issueCreditNote,
  // deleteDraftInvoice), avec la même règle d'auteur que le serveur (isDocumentOwner : jamais vrai sans identifiant).
  const isOwnInvoice = (inv: Invoice) => isDocumentOwner(inv.created_by, user?.id);

  const renderActionsMenu = (invoice: Invoice) => {
    const summary = getInvoicePaymentSummary(invoice, creditNotes);
    const isDraft = summary.kind === "draft";
    const status = String(invoice.status || "").toUpperCase();
    const isCancelled = status === "CANCELLED" || status === "ANNULEE";

    const canEditDraft = isDraft && Permissions.editDraftInvoice(user?.role, isOwnInvoice(invoice));
    // Mission 09, lot 4 : droits lus dans lib/permissions.ts, identiques au serveur.
    // Encaissement : tout membre de l'équipe, quel que soit l'auteur de la facture (décision du 2026-11-24).
    const canPay = !isDraft && !isCancelled && summary.remaining > 0 && Permissions.recordPayment(user?.role);
    const canCredit = !isDraft && !isCancelled && Boolean(onEmitCreditNote) && Permissions.issueCreditNote(user?.role, isOwnInvoice(invoice));
    const hasBusinessActions = canEditDraft || canPay || canCredit;

    // Une facture qui porte un paiement ou un avoir ne s'annule plus : elle se corrige par avoir.
    const canCancelInvoice = !isDraft && !isCancelled && summary.paid === 0 && summary.credited === 0 && status !== "PAID" && status !== "PAYEE" && Permissions.cancelIssuedInvoice(user?.role);
    const canDeleteInvoice = isDraft && Permissions.deleteDraftInvoice(user?.role, isOwnInvoice(invoice));

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer">
            <MoreVertical className="w-4 h-4" />
            <span className="sr-only">Actions de la facture {invoice.number}</span>
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56 bg-card border-border shadow-lg p-1.5 rounded-xl">
          {/* Groupe 1 : Consultation & Diffusion */}
          <DropdownMenuItem className="gap-2.5 cursor-pointer font-medium" onClick={() => setTimeout(() => onViewDetails(invoice), 0)}>
            <Info className="w-4 h-4 text-primary" /> Voir les détails
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onPreview(invoice), 0)}>
            <Eye className="w-4 h-4 text-muted-foreground" /> Aperçu du document (A4)
          </DropdownMenuItem>
          <DropdownMenuItem
            className="gap-2.5 cursor-pointer"
            onClick={() => setTimeout(() => { onDownloadPDF(invoice) }, 0)}
            disabled={isDownloading === invoice.id}
          >
            <Download className="w-4 h-4 text-muted-foreground" />
            {isDownloading === invoice.id ? "Génération…" : "Télécharger PDF"}
          </DropdownMenuItem>
          {/* Un brouillon n'est pas émis et une facture annulée n'est plus due : on ne les envoie pas au client. */}
          {!isDraft && !isCancelled && (
            <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => setSharingInvoice(invoice), 0)}>
              <Send className="w-4 h-4 text-primary" /> Envoyer au client
            </DropdownMenuItem>
          )}

          {/* Groupe 2 : Gestion Métier & Règlements */}
          {hasBusinessActions && (
            <>
              <DropdownMenuSeparator className="my-1 bg-border/60" />
              {canEditDraft && (
                <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => { onEdit(invoice.id) }, 0)}>
                  <Edit2 className="w-4 h-4 text-muted-foreground" /> Modifier le brouillon
                </DropdownMenuItem>
              )}
              {canPay && (
                <DropdownMenuItem className="gap-2.5 cursor-pointer font-medium" onClick={() => setTimeout(() => onRecordPayment(invoice), 0)}>
                  <CreditCard className="w-4 h-4 text-emerald-600 dark:text-emerald-400" /> Enregistrer un règlement
                </DropdownMenuItem>
              )}
              {canCredit && onEmitCreditNote && (
                <DropdownMenuItem className="gap-2.5 cursor-pointer" onClick={() => setTimeout(() => onEmitCreditNote(invoice), 0)}>
                  <RotateCcw className="w-4 h-4 text-muted-foreground" /> Émettre un avoir
                </DropdownMenuItem>
              )}
            </>
          )}

          {/* Groupe 3 : Actions Sensibles & Destructives */}
          {(canCancelInvoice || canDeleteInvoice) && (
            <>
              <DropdownMenuSeparator className="my-1 bg-border/60" />
              {canCancelInvoice && (
                <DropdownMenuItem
                  className="gap-2.5 cursor-pointer text-amber-700 dark:text-amber-400 focus:text-amber-700 dark:focus:text-amber-300"
                  onClick={() => setTimeout(() => onCancel(invoice), 0)}
                >
                  <Ban className="w-4 h-4 text-amber-600 dark:text-amber-400" /> Annuler la facture
                </DropdownMenuItem>
              )}
              {canDeleteInvoice && (
                <DropdownMenuItem
                  className="gap-2.5 cursor-pointer text-destructive focus:text-destructive"
                  onClick={() => setTimeout(() => onDelete(invoice.id), 0)}
                >
                  <Trash2 className="w-4 h-4 text-destructive" /> Supprimer
                </DropdownMenuItem>
              )}
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  const dueLine = (invoice: Invoice) => {
    const summary = getInvoicePaymentSummary(invoice, creditNotes);
    if (!invoice.dueDate || summary.kind === "paid" || summary.kind === "cancelled") return null;
    return (
      <span className={cn("block text-[11px] tabular-nums whitespace-nowrap", summary.isOverdue ? "font-semibold text-red-700 dark:text-red-300" : "text-muted-foreground")}>
        {summary.isOverdue ? "Échue le" : "Échéance"} {formatDate(invoice.dueDate)}
      </span>
    );
  };

  const emptyState = (
    <ListEmptyState
      icon={FileText}
      title="Aucune facture"
      isFiltered={isFiltered}
      description="Aucune facture enregistrée pour le moment. Créez-en une ou convertissez un devis validé."
      onReset={onResetFilters}
      createLabel="Nouvelle facture"
      onCreate={canCreate ? onCreateInvoice : undefined}
    />
  );

  const listKey = invoices[0]?.id ?? "vide";

  return (
    <>
      {invoices.length === 0 ? (
        <div className="flex-1 min-h-0 overflow-y-auto">{emptyState}</div>
      ) : viewFormat === "horizontal" ? (
        <EntityList layout="horizontal" resetKey={listKey}>
          {invoices.map((invoice, index) => (
            <EntityRow
              key={invoice.id}
              entityId={invoice.id}
              index={index}
              icon={<EntityIcon><FileText /></EntityIcon>}
              title={<span className="font-mono">{displayDocumentNumber(invoice.number)}</span>}
              badge={<InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />}
              subtitle={<>{invoice.clientName || "—"} · {formatDate(invoice.date)}</>}
              valueLabel="Total TTC"
              value={formatCurrency(invoice.total)}
              actions={renderActionsMenu(invoice)}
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
                icon={<EntityIcon><FileText /></EntityIcon>}
                badge={<InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />}
                actions={renderActionsMenu(invoice)}
                title={<span className="font-mono">{displayDocumentNumber(invoice.number)}</span>}
                titleText={invoice.number}
                footerLabel="Total TTC"
                footerValue={formatCurrency(invoice.total)}
                footerExtra={
                  summary.kind === "partial" ? (
                    <div className="mt-2">
                      <div className="flex justify-between text-[11px] text-muted-foreground mb-1 tabular-nums">
                        <span>Réglé à {summary.progress} %</span>
                        <span>Reste {formatCurrency(summary.remaining)}</span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-secondary overflow-hidden">
                        <div className="h-full bg-primary" style={{ width: `${summary.progress}%` }} />
                      </div>
                    </div>
                  ) : undefined
                }
              >
                <p className="truncate font-medium" title={invoice.clientName}>{invoice.clientName || "—"}</p>
                <EntityCardLine icon={<Calendar />}>
                  <span className="tabular-nums">{formatDate(invoice.date)}</span>
                </EntityCardLine>
              </EntityCard>
            );
          })}
        </EntityList>
      ) : (
        <DataTable>
          <DataTableHead>
            <DataTableRow>
              <DataTableHeaderCell>Facture</DataTableHeaderCell>
              <DataTableHeaderCell>Client</DataTableHeaderCell>
              <DataTableHeaderCell>Date</DataTableHeaderCell>
              <DataTableHeaderCell>Statut</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Total TTC</DataTableHeaderCell>
              <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {invoices.map((invoice) => (
              <DataTableRow key={invoice.id} data-entity-id={invoice.id}>
                <DataTableCell className="whitespace-nowrap">
                  <div className="flex items-center gap-3">
                    <EntityIcon size="sm"><FileText /></EntityIcon>
                    <span className="font-mono text-xs font-semibold text-foreground">{displayDocumentNumber(invoice.number)}</span>
                  </div>
                </DataTableCell>
                <DataTableCell className="w-full max-w-[240px]">
                  <span className="block truncate" title={invoice.clientName}>{invoice.clientName || "—"}</span>
                  {invoice.subject && <span className="block truncate text-xs font-normal text-muted-foreground" title={invoice.subject}>{invoice.subject}</span>}
                </DataTableCell>
                <DateCell>
                  {formatDate(invoice.date)}
                  {dueLine(invoice)}
                </DateCell>
                <DataTableCell className="whitespace-nowrap">
                  <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} showRemaining />
                </DataTableCell>
                <AmountCell amount={invoice.total} />
                <ActionsCell>{renderActionsMenu(invoice)}</ActionsCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
      {sharingInvoice && (
        <ShareDocumentModal
          open={!!sharingInvoice}
          onOpenChange={(open) => !open && setSharingInvoice(null)}
          document={sharingInvoice}
          type="invoice"
        />
      )}
    </>
  );
}
