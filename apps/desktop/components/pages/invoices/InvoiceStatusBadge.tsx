"use client";

import * as React from "react";
import { StatusBadge, type StatusBadgeVariant } from "@workspace/ui/components/status-badge";
import { formatCurrency } from "@/lib/utils";
import type { CreditNote, Invoice } from "@/lib/store";
import { getInvoicePaymentSummary, type InvoicePaymentKind } from "@/lib/utils/invoice-payment";

const VARIANTS: Record<InvoicePaymentKind, StatusBadgeVariant> = {
  draft: "invoice-draft",
  cancelled: "invoice-cancelled",
  paid: "invoice-paid",
  partial: "invoice-partial",
  unpaid: "invoice-unpaid",
};

interface InvoiceStatusBadgeProps {
  invoice: Invoice;
  creditNotes?: CreditNote[];
  /** Affiche sous le badge ce qui reste dû (listes). La fiche, elle, montre déjà ces montants. */
  showRemaining?: boolean;
}

/** Badge de paiement d'une facture, identique dans la liste, les cartes et la fiche. */
export function InvoiceStatusBadge({ invoice, creditNotes, showRemaining = false }: InvoiceStatusBadgeProps) {
  const summary = getInvoicePaymentSummary(invoice, creditNotes);
  const badge = <StatusBadge variant={VARIANTS[summary.kind]} />;
  if (!showRemaining || summary.kind !== "partial") return badge;
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      {badge}
      <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap">Reste {formatCurrency(summary.remaining)}</span>
    </span>
  );
}
