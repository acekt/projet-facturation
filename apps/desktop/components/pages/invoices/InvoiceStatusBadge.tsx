"use client";

import * as React from "react";
import { Ban, CalendarDays, Check, CircleDot, ClockAlert, Pencil, type LucideIcon } from "lucide-react";
import { StatusPill } from "@workspace/ui/components/status-badge";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { formatCurrency, getLocalTodayIso } from "@/lib/utils";
import type { CreditNote, Invoice } from "@/lib/store";
import { invoiceState, type InvoiceStateKey } from "@/lib/utils/document-status";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";

const LOOK: Record<InvoiceStateKey, { tone: Tone; icon: LucideIcon }> = {
  draft: { tone: "neutre", icon: Pencil },
  cancelled: { tone: "neutre", icon: Ban },
  paid: { tone: "turquoise", icon: Check },
  partial: { tone: "ambre", icon: CircleDot },
  overdue: { tone: "corail", icon: ClockAlert },
  upcoming: { tone: "royal", icon: CalendarDays },
};

interface InvoiceStatusBadgeProps {
  invoice: Invoice;
  creditNotes?: CreditNote[];
  /** Affiche sous l'étiquette ce qui reste dû (listes). La fiche, elle, montre déjà ces montants. */
  showRemaining?: boolean;
}

/** État d'une facture, identique dans la liste, les cartes et la fiche (ADR-0109). */
export function InvoiceStatusBadge({ invoice, creditNotes, showRemaining = false }: InvoiceStatusBadgeProps) {
  const todayIso = getLocalTodayIso();
  const summary = getInvoicePaymentSummary(invoice, creditNotes, todayIso);
  const state = invoiceState(invoice, summary, todayIso);
  const pill = <StatusPill tone={LOOK[state.key].tone} icon={LOOK[state.key].icon}>{state.label}</StatusPill>;
  if (!showRemaining || summary.kind !== "partial") return pill;
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      {pill}
      <span className="pl-1 text-xs leading-snug whitespace-nowrap text-muted-foreground tabular-nums">Reste {formatCurrency(summary.remaining)}</span>
    </span>
  );
}
