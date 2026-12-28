import { QUOTE_STATUS, INVOICE_STATUS } from "@/lib/constants";
/**
 * StatusBadge — Dictionnaire centralisé de tous les statuts
 * ===========================================================
 * Remplace les fonctions getStatusBadge() et getPaymentBadge() inline dans chaque page.
 *
 * Utilisation :
 *   // Statut de paiement d'une facture (avec montants)
 *   <StatusBadge variant="invoice-paid" amount={385500} />
 *   <StatusBadge variant="invoice-partial" paidAmount={180000} remainingAmount={205500} />
 *   <StatusBadge variant="invoice-unpaid" remainingAmount={385500} />
 *
 *   // Statut d'un devis
 *   <StatusBadge variant="quote-pending" />
 *   <StatusBadge variant="quote-converted" />
 *   <StatusBadge variant="quote-sent" />
 *   <StatusBadge variant="quote-refused" />
 *   <StatusBadge variant="quote-expired" />
 *
 *   // Statut générique
 *   <StatusBadge variant="active" />
 *   <StatusBadge variant="inactive" />
 */

import * as React from "react";
import { cn, formatCurrency } from "../lib/utils";

// ── Dictionnaire de variantes ──────────────────────────────────────────────────
const VARIANT_MAP = {
  // Factures — statuts de paiement
  "invoice-draft": {
    base: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    label: "Brouillon",
  },
  "invoice-paid": {
    base: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    label: "Soldée",
  },
  "invoice-partial": {
    base: "bg-orange-100 text-orange-700 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30",
    label: "Partielle",
  },
  "invoice-unpaid": {
    base: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
    label: "Non payée",
  },
  // Facture annulée par un avoir (ADR-0102) : même libellé que la liste des factures.
  "invoice-cancelled": {
    base: "bg-rose-100 text-rose-700 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30",
    label: "Annulée (avoir)",
  },
  // Devis — statuts de cycle de vie
  "quote-draft": {
    base: "bg-slate-100 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    label: "Brouillon",
  },
  "quote-pending": {
    base: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    label: "En attente",
  },
  "quote-converted": {
    base: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    label: "Converti",
  },
  "quote-sent": {
    base: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
    label: "Envoyé",
  },
  "quote-refused": {
    base: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
    label: "Refusé",
  },
  "quote-expired": {
    base: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
    label: "Expiré",
  },
  // Génériques
  active: {
    base: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    label: "Actif",
  },
  inactive: {
    base: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
    label: "Inactif",
  },
  success: {
    base: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
    label: "",
  },
  warning: {
    base: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
    label: "",
  },
  danger: {
    base: "bg-red-50 text-red-700 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30",
    label: "",
  },
  neutral: {
    base: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
    label: "",
  },
} as const;

export type StatusBadgeVariant = keyof typeof VARIANT_MAP;

interface StatusBadgeProps {
  variant: StatusBadgeVariant;
  /** Montant total pour invoice-paid */
  amount?: number;
  /** Montant payé pour invoice-partial */
  paidAmount?: number;
  /** Montant restant pour invoice-partial ou invoice-unpaid */
  remainingAmount?: number;
  /** Montant couvert par des avoirs (invoice-partial) : affiché à part, ce n'est pas un encaissement. */
  creditedAmount?: number;
  /** Étiquette personnalisée (ex : catégorie de service) */
  label?: string;
  className?: string;
}

export function StatusBadge({
  variant,
  amount,
  paidAmount,
  remainingAmount,
  creditedAmount,
  label,
  className,
}: StatusBadgeProps) {
  const config = VARIANT_MAP[variant];

  // Construction du libellé selon le variant
  let text: React.ReactNode = label ?? config.label;

  if (variant === "invoice-paid" && amount !== undefined) {
    text = `Soldée (${formatCurrency(amount)})`;
  } else if (
    variant === "invoice-partial" &&
    paidAmount !== undefined &&
    remainingAmount !== undefined
  ) {
    text = creditedAmount && creditedAmount > 0
      ? `Partielle · Payé : ${formatCurrency(paidAmount)} · Avoir : ${formatCurrency(creditedAmount)} · Reste : ${formatCurrency(remainingAmount)}`
      : `Partielle · Payé : ${formatCurrency(paidAmount)} · Reste : ${formatCurrency(remainingAmount)}`;
  } else if (variant === "invoice-unpaid" && remainingAmount !== undefined) {
    text = `Non payée · Reste : ${formatCurrency(remainingAmount)}`;
  }

  return (
    <span
      className={cn(
        "inline-flex items-center justify-center rounded-md border px-2 py-0.5",
        "text-xs font-medium whitespace-nowrap shrink-0 transition-colors",
        config.base,
        className,
      )}
    >
      {text}
    </span>
  );
}

// ── Helper : convertit un statut Invoice en variante StatusBadge ───────────────
type InvoiceStatus = (typeof INVOICE_STATUS)[keyof typeof INVOICE_STATUS];
interface InvoicePaymentInfo {
  status: InvoiceStatus;
  paidAmount: number;
  remainingAmount: number;
  total: number;
  /** Montant déjà couvert par des avoirs actifs. */
  creditedAmount?: number;
}

/**
 * Variante du badge de paiement d'une facture. Mêmes règles que `getPaymentBadge` de la liste des factures
 * (ADR-0102) : une facture annulée, ou soldée uniquement par avoir, est « Annulée (Avoir) » ; les avoirs
 * comptent dans le montant couvert, sinon une facture à « Reste : 0 » s'affichait « Non payé ».
 */
export function getInvoiceStatusVariant(
  info: InvoicePaymentInfo,
): StatusBadgeVariant {
  const { paidAmount, total } = info;
  const credited = info.creditedAmount ?? 0;
  const status = String(info.status ?? "").toLowerCase();
  if (status === "draft" || status === "brouillon") return "invoice-draft";
  if (status === "cancelled" || status === "annulee" || status === "annulée") return "invoice-cancelled";
  const covered = paidAmount + credited;
  if (total > 0 && covered >= total) return paidAmount === 0 && credited > 0 ? "invoice-cancelled" : "invoice-paid";
  if (covered > 0) return "invoice-partial";
  return "invoice-unpaid";
}

// ── Helper : convertit un statut Quote en variante StatusBadge ────────────────
type QuoteStatus = (typeof QUOTE_STATUS)[keyof typeof QUOTE_STATUS];

export function getQuoteStatusVariant(status: QuoteStatus): StatusBadgeVariant {
  switch (status) {
    case "draft" as any:
    case "BROUILLON" as any:
      return "quote-draft";
    case QUOTE_STATUS.CONVERTI:
      return "quote-converted";
    case QUOTE_STATUS.ENVOYE:
      return "quote-sent";
    case QUOTE_STATUS.REFUSE:
      return "quote-refused";
    case QUOTE_STATUS.EXPIRE:
    case QUOTE_STATUS.EXPIRED:
      return "quote-expired";
    case QUOTE_STATUS.EN_ATTENTE:
    default:
      return "quote-pending";
  }
}
