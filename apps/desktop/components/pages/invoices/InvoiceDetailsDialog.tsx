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
import { Badge } from "@workspace/ui/components/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import {
  FileText,
  User,
  Calendar,
  CreditCard,
  RotateCcw,
  CheckCircle2,
  Clock,
  Printer,
  Eye,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Receipt,
} from "lucide-react";
import { formatCurrency, formatDate } from "@/lib/utils";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { getInvoicePaymentSummary, isActiveCreditNote } from "@/lib/utils/invoice-payment";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";
import type { Invoice, CreditNote } from "@/lib/store";
import { PAYMENT_CANCEL_REASON_MIN_LENGTH } from "@/lib/permissions";

interface InvoiceDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  creditNotes?: CreditNote[];
  onOpenPreview: (invoice: Invoice) => void;
  onRecordPayment?: (invoice: Invoice) => void;
  /** Mission 09, lot 4 : annulation d'un paiement (administrateur, motif obligatoire). Absent = action non proposée. */
  onCancelPayment?: (paymentId: string, reason: string) => Promise<boolean>;
}

export function InvoiceDetailsDialog({
  isOpen,
  onOpenChange,
  invoice,
  creditNotes,
  onOpenPreview,
  onRecordPayment,
  onCancelPayment,
}: InvoiceDetailsDialogProps) {
  const [cancellingPaymentId, setCancellingPaymentId] = React.useState<string | null>(null);
  const [cancelReason, setCancelReason] = React.useState("");
  const [isCancellingPayment, setIsCancellingPayment] = React.useState(false);

  React.useEffect(() => {
    setCancellingPaymentId(null);
    setCancelReason("");
  }, [invoice?.id, isOpen]);

  if (!invoice) return null;

  // Même règle que la liste (ADR-0106) : une facture due aujourd'hui n'est pas échue, un avoir annulé ne compte pas.
  const summary = getInvoicePaymentSummary(invoice, creditNotes);
  const { paid: totalPaid, credited: totalCredited, remaining, isOverdue } = summary;
  const canRecordPayment = Boolean(onRecordPayment) && remaining > 0 && summary.kind !== "draft" && summary.kind !== "cancelled";

  const invoiceCreditNotes = (creditNotes || []).filter((cn) => cn.invoiceId === invoice.id && isActiveCreditNote(cn));

  const payments = invoice.payments || [];
  const items = invoice.items || [];

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 mb-1">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary flex-shrink-0">
                <FileText className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-foreground text-base font-bold flex items-center gap-2">
                  <span>Facture <span className="font-mono">{displayDocumentNumber(invoice.number)}</span></span>
                </DialogTitle>
                <div className="flex items-center gap-2 mt-1">
                  <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />
                  <span className="text-xs text-muted-foreground">Émise le {formatDate(invoice.date)}</span>
                </div>
              </div>
            </div>
          </div>
          <VisuallyHidden>
            <DialogDescription>
              Détails et règlements de la facture {invoice.number}
            </DialogDescription>
          </VisuallyHidden>
        </DialogHeader>

        <div className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-sm">
          {/* Synthèse Financière Card */}
          <div className="p-4 rounded-xl bg-secondary/40 border border-border/60">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center sm:text-left">
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Total TTC
                </span>
                <p className="text-base font-bold text-foreground tabular-nums mt-0.5">
                  {formatCurrency(invoice.total)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  Encaissé
                </span>
                <p className="text-base font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                  {formatCurrency(totalPaid)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-orange-600 dark:text-orange-400">
                  Avoirs déduits
                </span>
                <p className="text-base font-bold text-orange-600 dark:text-orange-400 tabular-nums mt-0.5">
                  {formatCurrency(totalCredited)}
                </p>
              </div>
              <div>
                <span className="text-xs font-medium text-muted-foreground">
                  Reste à payer
                </span>
                <p
                  className={`text-base font-bold tabular-nums mt-0.5 ${
                    remaining === 0
                      ? "text-emerald-600 dark:text-emerald-400"
                      : isOverdue
                      ? "text-rose-600 dark:text-rose-400"
                      : "text-foreground"
                  }`}
                >
                  {formatCurrency(remaining)}
                </p>
              </div>
            </div>
          </div>

          <DocumentTaxBreakdown
            subtotal={invoice.subtotal}
            discount={invoice.discount}
            taxBase={invoice.taxBase}
            cssAmount={invoice.cssAmount}
            tpsAmount={invoice.tpsAmount}
            tvaAmount={invoice.tvaAmount}
          />

          {invoice.subject && (
            <p className="text-sm text-foreground break-words">
              <span className="text-muted-foreground">Objet : </span>
              {invoice.subject}
            </p>
          )}

          {/* Grille Métadonnées Client & Échéance */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1">
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <User className="w-3.5 h-3.5 text-primary" /> Client facturé
              </div>
              <p className="text-foreground font-semibold text-sm truncate" title={invoice.clientName}>
                {invoice.clientName || "—"}
              </p>
              {invoice.clientEmail && (
                <p className="text-muted-foreground text-[11px] truncate">{invoice.clientEmail}</p>
              )}
            </div>

            <div className="p-3 rounded-lg bg-secondary/20 border border-border/50 space-y-1">
              <div className="flex items-center gap-1.5 text-muted-foreground font-medium">
                <Calendar className="w-3.5 h-3.5 text-primary" /> Date d'échéance
              </div>
              <p className="text-foreground font-semibold text-sm tabular-nums">
                {invoice.dueDate ? formatDate(invoice.dueDate) : "Paiement à réception"}
              </p>
              {isOverdue && (
                <p className="text-rose-600 dark:text-rose-400 font-semibold text-[11px] flex items-center gap-1">
                  <AlertCircle className="w-3 h-3" /> Facture échue, non soldée
                </p>
              )}
            </div>
          </div>

          {/* Historique des Règlements */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5 text-primary" />
                Règlements encaissés ({payments.length})
              </span>
              {canRecordPayment && onRecordPayment && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenChange(false);
                    onRecordPayment(invoice);
                  }}
                  className="text-primary hover:underline font-semibold cursor-pointer"
                >
                  + Enregistrer un règlement
                </button>
              )}
            </div>

            {payments.length > 0 ? (
              <div className="rounded-lg border border-border overflow-hidden">
                <Table className="text-xs">
                  <TableHeader className="bg-muted sticky top-0">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-3 py-2 h-8">Date</TableHead>
                      <TableHead className="px-3 py-2 h-8">Mode</TableHead>
                      <TableHead className="px-3 py-2 h-8">Référence</TableHead>
                      <TableHead className="px-3 py-2 h-8 text-right">Montant</TableHead>
                      {onCancelPayment && <TableHead className="px-3 py-2 h-8 w-20" />}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {payments.map((p) => (
                      <TableRow key={p.id}>
                        <TableCell className="px-3 py-2 text-xs tabular-nums whitespace-nowrap">
                          {p.date ? formatDate(p.date) : "—"}
                        </TableCell>
                        <TableCell className="px-3 py-2 whitespace-nowrap">{p.paymentMethod}</TableCell>
                        <TableCell className="px-3 py-2 font-mono text-xs text-muted-foreground whitespace-nowrap">
                          {p.reference || "—"}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right font-bold text-emerald-600 dark:text-emerald-400 tabular-nums whitespace-nowrap">
                          +{formatCurrency(p.amount)}
                        </TableCell>
                        {onCancelPayment && (
                          <TableCell className="px-3 py-2 text-right">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                              onClick={() => { setCancellingPaymentId(p.id); setCancelReason(""); }}
                              disabled={isCancellingPayment}
                            >
                              Annuler
                            </Button>
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            ) : (
              <div className="p-3 text-center rounded-lg bg-secondary/20 border border-border/50 text-xs text-muted-foreground">
                Aucun règlement enregistré pour le moment.
              </div>
            )}

            {onCancelPayment && cancellingPaymentId && (() => {
              const target = payments.find((p) => p.id === cancellingPaymentId);
              if (!target) return null;
              const reasonOk = cancelReason.trim().length >= PAYMENT_CANCEL_REASON_MIN_LENGTH;
              return (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 space-y-2" role="group" aria-label="Annulation du paiement">
                  <p className="text-xs font-semibold text-destructive">
                    Annuler le paiement de {formatCurrency(target.amount)}{target.reference ? ` (${target.reference})` : ""} ?
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Le paiement et son écriture au livre des comptes seront annulés, le statut de la facture recalculé, et l&apos;annulation tracée au journal d&apos;audit avec votre motif.
                  </p>
                  <label htmlFor="cancel-payment-reason" className="text-xs font-medium">Motif (obligatoire)</label>
                  <textarea
                    id="cancel-payment-reason"
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    rows={2}
                    maxLength={300}
                    placeholder="Ex. : montant saisi par erreur, paiement enregistré sur la mauvaise facture…"
                    className="w-full rounded-md border border-border bg-background px-2 py-1.5 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={isCancellingPayment} onClick={() => setCancellingPaymentId(null)}>
                      Garder le paiement
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      className="h-8 text-xs"
                      disabled={!reasonOk || isCancellingPayment}
                      onClick={async () => {
                        setIsCancellingPayment(true);
                        try {
                          const ok = await onCancelPayment(target.id, cancelReason.trim());
                          if (ok) { setCancellingPaymentId(null); setCancelReason(""); }
                        } finally {
                          setIsCancellingPayment(false);
                        }
                      }}
                    >
                      {isCancellingPayment ? "Annulation…" : "Confirmer l'annulation"}
                    </Button>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Avoirs rattachés si existants */}
          {invoiceCreditNotes.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <RotateCcw className="w-3.5 h-3.5 text-orange-600" /> Avoirs et remboursements imputés ({invoiceCreditNotes.length})
              </div>
              <div className="rounded-lg border border-border overflow-hidden">
                <Table className="text-xs">
                  <TableHeader className="bg-muted sticky top-0">
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="px-3 py-2 h-8">Avoir N°</TableHead>
                      <TableHead className="px-3 py-2 h-8">Date</TableHead>
                      <TableHead className="px-3 py-2 h-8 text-right">Montant imputé</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invoiceCreditNotes.map((cn) => (
                      <TableRow key={cn.id}>
                        <TableCell className="px-3 py-2 font-mono text-xs font-medium whitespace-nowrap">
                          {displayDocumentNumber(cn.number)}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-xs tabular-nums whitespace-nowrap">
                          {cn.date ? formatDate(cn.date) : "—"}
                        </TableCell>
                        <TableCell className="px-3 py-2 text-right font-bold text-orange-600 dark:text-orange-400 tabular-nums whitespace-nowrap">
                          -{formatCurrency(cn.total)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </div>
          )}

          <DocumentLinesTable items={items} />
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-4 border-t border-border">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Fermer
          </Button>
          <Button
            className="gap-2 cursor-pointer"
            onClick={() => {
              onOpenChange(false);
              onOpenPreview(invoice);
            }}
          >
            <Eye className="w-4 h-4" />
            Aperçu A4 (imprimer, PDF)
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

