import * as React from "react";
import { Ban, Check, CircleDot, CircleSlash, Clock, Pencil, type LucideIcon } from "lucide-react";
import { cn } from "../lib/utils";
import { TONE_SOFT, type Tone } from "./icon-tile";

/** Étiquette d'état : une couleur, une icône, quelques mots. Sur une ligne choisie, son fond passe au blanc. */
export function StatusPill({ tone, icon: Icon, className, children }: { tone: Tone; icon?: LucideIcon | null; className?: string; children: React.ReactNode }) {
  return (
    <span
      data-slot="status"
      className={cn(
        "inline-flex min-h-[27px] shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        Icon && "pr-3 pl-2",
        TONE_SOFT[tone],
        className,
      )}
    >
      {Icon && <Icon aria-hidden="true" className="size-3.5 shrink-0" />}
      {children}
    </span>
  );
}

/** Une facture citée ailleurs que dans sa liste, et un compte : la même couleur et la même icône partout. */
const VARIANT_MAP = {
  "invoice-draft": { tone: "neutre", icon: Pencil, label: "Brouillon" },
  "invoice-paid": { tone: "turquoise", icon: Check, label: "Soldée" },
  "invoice-partial": { tone: "ambre", icon: CircleDot, label: "Partielle" },
  "invoice-unpaid": { tone: "royal", icon: Clock, label: "Non payée" },
  // Facture annulée par un avoir (ADR-0102) : même libellé que la liste des factures.
  "invoice-cancelled": { tone: "neutre", icon: Ban, label: "Annulée (avoir)" },
  active: { tone: "turquoise", icon: Check, label: "Actif" },
  inactive: { tone: "neutre", icon: CircleSlash, label: "Inactif" },
} as const satisfies Record<string, { tone: Tone; icon: LucideIcon; label: string }>;

export type StatusBadgeVariant = keyof typeof VARIANT_MAP;

export function StatusBadge({ variant, label, className }: { variant: StatusBadgeVariant; /** Remplace le libellé habituel (« Désactivé »). */ label?: string; className?: string }) {
  const { tone, icon, label: usual } = VARIANT_MAP[variant];
  return (
    <StatusPill tone={tone} icon={icon} className={className}>
      {label ?? usual}
    </StatusPill>
  );
}

/**
 * Variante du badge de paiement d'une facture. Mêmes règles que `getPaymentBadge` de la liste des factures
 * (ADR-0102) : une facture annulée, ou soldée uniquement par avoir, est « Annulée (Avoir) » ; les avoirs
 * comptent dans le montant couvert, sinon une facture à « Reste : 0 » s'affichait « Non payé ».
 */
export function getInvoiceStatusVariant(info: {
  status: string;
  paidAmount: number;
  total: number;
  remainingAmount?: number;
  /** Montant déjà couvert par des avoirs actifs. */
  creditedAmount?: number;
}): StatusBadgeVariant {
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
