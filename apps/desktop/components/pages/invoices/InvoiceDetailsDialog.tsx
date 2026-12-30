"use client";

import * as React from "react";
import { Eye, HandCoins } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { Label } from "@workspace/ui/components/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { Textarea } from "@workspace/ui/components/textarea";
import { CardEmpty } from "@/components/features/common/SectionCard";
import { DetailsDialog, DetailsRows, DetailsSection, FactStrip } from "@/components/features/common/DetailsDialog";
import { DocumentLinesTable } from "@/components/features/common/DocumentLinesTable";
import { DocumentTaxBreakdown } from "@/components/features/common/DocumentTaxBreakdown";
import type { CreditNote, Invoice } from "@/lib/store";
import { PAYMENT_CANCEL_REASON_MIN_LENGTH } from "@/lib/permissions";
import { formatCurrency, formatDate } from "@/lib/utils";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { getInvoicePaymentSummary, isActiveCreditNote } from "@/lib/utils/invoice-payment";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";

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
  const { paid, credited, remaining, isOverdue, kind } = summary;
  const isDraft = kind === "draft";
  const canRecordPayment = Boolean(onRecordPayment) && remaining > 0 && !isDraft && kind !== "cancelled";
  const invoiceCreditNotes = (creditNotes || []).filter((cn) => cn.invoiceId === invoice.id && isActiveCreditNote(cn));
  const payments = invoice.payments || [];
  const cancelling = onCancelPayment ? payments.find((p) => p.id === cancellingPaymentId) : undefined;

  const confirmPaymentCancellation = async (paymentId: string) => {
    if (!onCancelPayment) return;
    setIsCancellingPayment(true);
    try {
      if (await onCancelPayment(paymentId, cancelReason.trim())) {
        setCancellingPaymentId(null);
        setCancelReason("");
      }
    } finally {
      setIsCancellingPayment(false);
    }
  };

  return (
    <DetailsDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<InitialsAvatar name={invoice.clientName} className="size-12 rounded-2xl text-base" />}
      title={isDraft ? "Brouillon de facture" : `Facture ${displayDocumentNumber(invoice.number)}`}
      description={invoice.clientName || "Sans client"}
      status={<InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          <Button
            onClick={() => {
              onOpenChange(false);
              onOpenPreview(invoice);
            }}
          >
            <Eye /> Aperçu A4 (imprimer, PDF)
          </Button>
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Total TTC", value: formatCurrency(invoice.total) },
          { label: "Encaissé", value: formatCurrency(paid), tone: paid > 0 ? "turquoise" : undefined },
          ...(credited > 0 ? [{ label: "Avoirs déduits", value: `−${formatCurrency(credited)}` }] : []),
          { label: "Reste à payer", value: formatCurrency(remaining), tone: isOverdue ? "corail" : remaining === 0 && !isDraft ? "turquoise" : undefined },
        ]}
      />

      <DetailsRows
        rows={[
          ...(invoice.subject ? [["Objet", invoice.subject] as const] : []),
          ["Date de la facture", formatDate(invoice.date) || "—"],
          ["Échéance", invoice.dueDate ? formatDate(invoice.dueDate) : "Paiement à réception"],
          ...(invoice.clientEmail ? [["E-mail du client", invoice.clientEmail] as const] : []),
        ]}
      />

      <DetailsSection
        title={payments.length > 0 ? `Règlements encaissés (${payments.length})` : "Règlements"}
        action={
          canRecordPayment && onRecordPayment ? (
            <Button
              type="button"
              variant="soft"
              size="sm"
              onClick={() => {
                onOpenChange(false);
                onRecordPayment(invoice);
              }}
            >
              <HandCoins /> Enregistrer un règlement
            </Button>
          ) : undefined
        }
      >
        {payments.length === 0 ? (
          <CardEmpty>Aucun règlement enregistré pour le moment.</CardEmpty>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date</TableHead>
                  <TableHead>Mode</TableHead>
                  <TableHead className="max-sm:hidden">Référence</TableHead>
                  <TableHead className="text-right">Montant</TableHead>
                  {onCancelPayment && <TableHead className="w-px"><span className="sr-only">Action</span></TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="whitespace-nowrap tabular-nums">{p.date ? formatDate(p.date) : "—"}</TableCell>
                    <TableCell>{p.paymentMethod}</TableCell>
                    <TableCell className="break-words text-muted-foreground tabular-nums max-sm:hidden">{p.reference || "—"}</TableCell>
                    <TableCell className="text-right font-bold whitespace-nowrap text-turquoise-ink tabular-nums">+{formatCurrency(p.amount)}</TableCell>
                    {onCancelPayment && (
                      <TableCell className="py-1.5 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:bg-corail-soft hover:text-destructive"
                          onClick={() => {
                            setCancellingPaymentId(p.id);
                            setCancelReason("");
                          }}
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
        )}

        {cancelling && (
          <div role="group" aria-label="Annulation du règlement" className="mt-3 space-y-3 rounded-xl border border-corail/40 bg-corail-soft px-4 py-3.5">
            <div>
              <p className="text-sm font-semibold text-corail-ink">
                Annuler le règlement de {formatCurrency(cancelling.amount)}
                {cancelling.reference ? ` (${cancelling.reference})` : ""}&nbsp;?
              </p>
              <p className="pt-1 text-sm text-foreground">
                Le règlement et son écriture au livre des comptes seront annulés, et l&apos;état de la facture recalculé. L&apos;annulation et
                votre motif sont notés dans le journal d&apos;audit.
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cancel-payment-reason">Motif (obligatoire)</Label>
              <Textarea
                id="cancel-payment-reason"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                rows={2}
                maxLength={300}
                placeholder="Par exemple, règlement enregistré sur la mauvaise facture"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2.5">
              <Button type="button" variant="outline" size="sm" disabled={isCancellingPayment} onClick={() => setCancellingPaymentId(null)}>
                Garder le règlement
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={cancelReason.trim().length < PAYMENT_CANCEL_REASON_MIN_LENGTH || isCancellingPayment}
                onClick={() => void confirmPaymentCancellation(cancelling.id)}
              >
                {isCancellingPayment ? "Annulation…" : "Confirmer l'annulation"}
              </Button>
            </div>
          </div>
        )}
      </DetailsSection>

      {invoiceCreditNotes.length > 0 && (
        <DetailsSection title={`Avoirs déduits (${invoiceCreditNotes.length})`}>
          <DetailsRows
            rows={invoiceCreditNotes.map((cn) => [
              `${displayDocumentNumber(cn.number)}${cn.date ? ` du ${formatDate(cn.date)}` : ""}`,
              <strong key={cn.id} className="whitespace-nowrap tabular-nums">−{formatCurrency(cn.total)}</strong>,
            ] as const)}
          />
        </DetailsSection>
      )}

      <DocumentLinesTable items={invoice.items || []} />

      <DocumentTaxBreakdown
        subtotal={invoice.subtotal}
        discount={invoice.discount}
        taxBase={invoice.taxBase}
        cssAmount={invoice.cssAmount}
        tpsAmount={invoice.tpsAmount}
        tvaAmount={invoice.tvaAmount}
        total={invoice.total}
      />
    </DetailsDialog>
  );
}
