import { localDay } from "@/lib/format";

/**
 * Règles de calcul du Hub (ADR-0106), identiques à celles du poste (MetricsRepository, lib/api/license.ts) : un même
 * chiffre ne peut pas différer entre l'application de l'entreprise et le Hub.
 */

const DAY_MS = 86_400_000;

// ---------------------------------------------------------------------------
// Entreprise : état réel de l'abonnement
// ---------------------------------------------------------------------------
export type TenantStatus = "active" | "trial" | "suspended" | "expired";
/** `grace` : échéance passée depuis 7 jours au plus, le poste fonctionne encore. */
export type TenantState = TenantStatus | "grace";
export const GRACE_PERIOD_DAYS = 7;

export interface LicenceState {
  state: TenantState;
  /** Date de licence, ou fin d'essai pour une entreprise à l'essai. */
  deadline: string | null;
  /** Jours restants (négatif si l'échéance est passée), null sans échéance. */
  daysLeft: number | null;
}

/**
 * Jours restants : l'écart entre deux dates du calendrier, celui que l'on compte en lisant la date affichée à côté.
 * Compté à l'heure près, deux essais finissant le même jour affichaient « dans 4 jours » et « dans 5 jours ».
 */
const calendarDays = (from: number, to: number) => Math.round((Date.parse(localDay(to)) - Date.parse(localDay(from))) / DAY_MS);

export function licenceState(
  tenant: { status?: string | null; licenseExpiresAt?: string | null; trialEndsAt?: string | null },
  now: number = Date.now(),
): LicenceState {
  const status = (tenant.status || "active").toLowerCase() as TenantStatus;
  const deadline = tenant.licenseExpiresAt || (status === "trial" ? tenant.trialEndsAt : null) || null;
  const ms = deadline ? new Date(deadline).getTime() : NaN;
  const daysLeft = Number.isFinite(ms) ? calendarDays(now, ms) : null;
  if (status === "suspended" || status === "expired") return { state: status, deadline, daysLeft };
  if (daysLeft !== null && ms < now) {
    // Les jours de grâce, eux, se comptent à l'heure près, comme sur le poste.
    const elapsed = Math.abs(Math.ceil((ms - now) / DAY_MS));
    return { state: elapsed <= GRACE_PERIOD_DAYS ? "grace" : "expired", deadline, daysLeft };
  }
  return { state: status, deadline, daysLeft };
}

/** Échéance à préparer : dans 30 jours au plus, ou déjà passée. L'accueil et la page des licences comptent les mêmes. */
export const RENEWAL_WINDOW_DAYS = 30;
export const isToRenew = ({ daysLeft }: Pick<LicenceState, "daysLeft">) => daysLeft !== null && daysLeft <= RENEWAL_WINDOW_DAYS;

/** Une entreprise qui peut encore émettre des documents. */
export const isOperational = (state: TenantState) => state === "active" || state === "trial" || state === "grace";

/** Équivalent mensuel d'une formule : l'annuel compte pour un douzième, le paiement unique pour zéro. */
export function monthlyPrice(priceXaf: unknown, billingPeriod: string | null | undefined): number {
  const price = Number(priceXaf) || 0;
  if (billingPeriod === "annual") return price / 12;
  if (billingPeriod === "lifetime") return 0;
  return price;
}

/** Revenu mensuel récurrent d'une entreprise : cliente (pas à l'essai) et licence encore valable. */
export function tenantMonthlyRevenue(
  status: string | null | undefined,
  state: TenantState,
  plan: { price_xaf?: unknown; billing_period?: string | null } | null | undefined,
): number {
  if ((status || "active").toLowerCase() !== "active" || state === "expired" || !plan) return 0;
  return monthlyPrice(plan.price_xaf, plan.billing_period);
}

// ---------------------------------------------------------------------------
// Documents
// ---------------------------------------------------------------------------
export interface InvoiceRow { id: string; tenant_id: string; total?: unknown; status?: string | null; date?: string | null; due_date?: string | null; created_at?: string | null; deleted_at?: string | null }
export interface PaymentRow { id: string; tenant_id: string; invoice_id?: string | null; amount?: unknown; payment_method?: string | null; date?: string | null; created_at?: string | null; deleted_at?: string | null }
export interface CreditNoteRow { id: string; tenant_id: string; invoice_id?: string | null; total?: unknown; status?: string | null; deleted_at?: string | null }
export interface QuoteRow { id: string; tenant_id: string; total?: unknown; status?: string | null; date?: string | null; valid_until?: string | null; created_at?: string | null; deleted_at?: string | null }

const amountOf = (v: unknown) => Math.round(Number(v) || 0);
/** `deleted_at` est du texte dans le Cloud : vide ou nul = document présent. */
export const isLive = (row: { deleted_at?: string | null }) => !row.deleted_at;
const upper = (v: unknown) => String(v ?? "").toUpperCase();
export const isDraftStatus = (status: unknown) => ["DRAFT", "BROUILLON"].includes(upper(status));
export const isIssuedStatus = (status: unknown) => !isDraftStatus(status) && !["CANCELLED", "ANNULEE"].includes(upper(status));

/** Devis qui peut encore devenir une facture : ni brouillon, ni converti, ni refusé, ni expiré (statut ou date de validité). */
export function isPendingQuote(quote: QuoteRow, today: string = localDay()): boolean {
  if (!isLive(quote) || !["EN_ATTENTE", "VALIDE", "ENVOYE", "PENDING", "SENT", "ACCEPTED"].includes(upper(quote.status))) return false;
  const validUntil = localDay(quote.valid_until);
  return !validUntil || validUntil >= today;
}

/** Jour du document : sa date, sinon son jour de création au Gabon. */
export const documentDay = (row: { date?: string | null; created_at?: string | null }) => localDay(row.date || row.created_at || null);

export interface InvoiceBalance {
  id: string;
  tenantId: string;
  day: string;
  /** Total moins les avoirs actifs. */
  net: number;
  paid: number;
  outstanding: number;
  overdue: boolean;
}

/**
 * Situation de chaque facture émise : ni brouillon, ni annulée, ni supprimée. Les règlements et avoirs qui portent
 * sur une autre facture (annulée, supprimée) sont ignorés, comme sur le poste.
 */
export function invoiceBalances(invoices: InvoiceRow[], payments: PaymentRow[], creditNotes: CreditNoteRow[], today: string = localDay()): InvoiceBalance[] {
  const paidBy = new Map<string, number>();
  for (const p of payments) {
    if (isLive(p) && p.invoice_id) paidBy.set(p.invoice_id, (paidBy.get(p.invoice_id) || 0) + amountOf(p.amount));
  }
  const creditedBy = new Map<string, number>();
  for (const c of creditNotes) {
    if (isLive(c) && c.invoice_id && upper(c.status) !== "CANCELLED") {
      creditedBy.set(c.invoice_id, (creditedBy.get(c.invoice_id) || 0) + amountOf(c.total));
    }
  }
  return invoices.filter((i) => isLive(i) && isIssuedStatus(i.status)).map((i) => {
    const total = amountOf(i.total);
    const credited = creditedBy.get(i.id) || 0;
    const paid = paidBy.get(i.id) || 0;
    const outstanding = Math.max(0, total - paid - credited);
    return {
      id: i.id,
      tenantId: i.tenant_id,
      day: documentDay(i),
      net: Math.max(0, total - credited),
      paid,
      outstanding,
      overdue: outstanding > 0 && !!i.due_date && localDay(i.due_date) < today,
    };
  });
}

export interface Totals { count: number; net: number; paid: number; outstanding: number; settled: number; overdue: number }
export const emptyTotals = (): Totals => ({ count: 0, net: 0, paid: 0, outstanding: 0, settled: 0, overdue: 0 });
export function addBalance(t: Totals, b: InvoiceBalance): Totals {
  t.count += 1;
  t.net += b.net;
  t.paid += b.paid;
  t.outstanding += b.outstanding;
  if (b.outstanding === 0) t.settled += 1;
  if (b.overdue) t.overdue += 1;
  return t;
}

/** Part du facturé déjà réglée. Un trop-perçu ne compense pas une autre facture ; null sans facture. */
export function recoveryRate(t: { net: number; outstanding: number }): number | null {
  return t.net > 0 ? Math.round(((t.net - t.outstanding) / t.net) * 1000) / 10 : null;
}

/** Règlements des factures émises seulement. */
export function countedPayments(payments: PaymentRow[], balances: InvoiceBalance[]): PaymentRow[] {
  const issued = new Set(balances.map((b) => b.id));
  return payments.filter((p) => isLive(p) && !!p.invoice_id && issued.has(p.invoice_id));
}

/** Modes de règlement : mêmes noms que sur le poste (Airtel et Moov au Gabon). Un mode personnalisé garde son nom. */
export function paymentMethodLabel(method: string | null | undefined): string {
  const name = (method || "").trim();
  if (!name) return "Non précisé";
  const m = name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  if (/\b(espece|especes|cash|liquide)\b/.test(m)) return "Espèces";
  if (m.includes("airtel")) return "Airtel Money";
  if (m.includes("moov")) return "Moov Money";
  if (/virement|transfer|\bbank\b/.test(m)) return "Virement Bancaire";
  if (/cheque|\bcheck\b/.test(m)) return "Chèque";
  if (/\bcarte\b|\bcard\b/.test(m)) return "Carte Bancaire";
  return name;
}
