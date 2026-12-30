import type { CreditNote, Invoice } from "@/lib/store";
import type { CashflowPoint, DashboardMetricsResponse } from "@/lib/types/api";
import { formatDate } from "@/lib/utils";
import { getInvoiceNetRemaining, isInvoicePendingPayment } from "@/lib/utils/counters";
import { resolveDashboardPeriod, type DashboardRange, type PeriodBounds } from "@/lib/utils/dashboard-period";
import { daysBetween } from "@/lib/utils/date-time";
import { capitalize, countInWords, plural } from "@/lib/utils/french";
import { LEDGER_ACCOUNT_LABELS, ledgerAccountOf, type LedgerAccountKey } from "@/lib/utils/ledger";

/** Textes et regroupements du tableau de bord (ADR-0109) : tout ce qui se calcule sans dessiner. */

export type DashboardData = Required<
  Omit<DashboardMetricsResponse, "growthPercent" | "previousRevenue" | "previousExpenses" | "cashPosition" | "paymentMethodData" | "pendingQuotesAmount">
> &
  Pick<DashboardMetricsResponse, "growthPercent" | "previousRevenue" | "previousExpenses" | "cashPosition">;

/** Complète une réponse partielle (cache d'une ancienne version, champ absent) : la page n'a plus de cas particulier. */
export function toDashboardData(metrics?: DashboardMetricsResponse | null): DashboardData {
  const m = metrics ?? ({} as Partial<DashboardMetricsResponse>);
  const pipeline = m.quotesPipelineAmount ?? { count: m.pendingQuotesCount ?? 0, ttc: m.pendingQuotesAmount ?? 0, ht: 0 };
  return {
    totalRevenue: m.totalRevenue || 0,
    growth: String(m.growth ?? "0"),
    growthPercent: m.growthPercent,
    previousRevenue: m.previousRevenue,
    previousExpenses: m.previousExpenses,
    cashPosition: m.cashPosition,
    pendingRevenue: m.pendingRevenue || 0,
    overdueRevenue: m.overdueRevenue || 0,
    paidCount: m.paidCount || 0,
    unpaidCount: m.unpaidCount || 0,
    partiallyPaidCount: m.partiallyPaidCount || 0,
    totalInvoicesCount: m.totalInvoicesCount || 0,
    pendingQuotesCount: m.pendingQuotesCount || 0,
    topClients: m.topClients ?? [],
    userPerformance: m.userPerformance ?? [],
    revenueData: m.revenueData ?? [],
    paymentMethods: m.paymentMethods ?? m.paymentMethodData ?? [],
    activityTimeline: m.activityTimeline ?? [],
    ledgerSummary: m.ledgerSummary ?? { totalIn: 0, totalOut: 0, netTreasury: 0, averageMonthlyExpenses: 0 },
    cashflowSeries: m.cashflowSeries ?? [],
    trendSeries: m.trendSeries ?? [],
    forecastMetrics: m.forecastMetrics ?? {
      expectedInflows30d: 0,
      weightedQuotesPipeline: 0,
      totalPendingQuotesAmount: 0,
      projectedNetCash30d: 0,
      collectionRate: null,
      quoteConversionRate: null,
    },
    stockMetrics: m.stockMetrics ?? { trackedCount: 0, lowStockCount: 0, outOfStockCount: 0, totalStockValue: 0, lowStockItems: [] },
    quotesPipelineAmount: pipeline,
  };
}

/** En dessous, une courbe mensuelle ne dit rien de plus que les jours. */
const TREND_MIN_POINTS = 3;

/** Points d'une tendance : les douze derniers mois quand la période se lit jour par jour, sinon la période. */
export function trendPoints(data: Pick<DashboardData, "trendSeries" | "cashflowSeries">): CashflowPoint[] {
  return data.trendSeries.length >= TREND_MIN_POINTS ? data.trendSeries : data.cashflowSeries;
}

const CIVILITY = /^(m|mr|mme|mlle|dr|me|pr)\.?$/i;

/** « Awa Démo » et « DÉMO Awa » donnent « Awa » : un nom de famille écrit en capitales n'est pas le prénom. */
export function firstNameOf(name: string | null | undefined): string {
  const words = String(name ?? "").split("@")[0].trim().split(/\s+/).filter((word) => word && !CIVILITY.test(word));
  return words.find((word) => word !== word.toUpperCase()) ?? words[0] ?? "";
}

export interface HeroMessage {
  sentence: string;
  /** Montant mis en valeur au début de la seconde ligne. */
  amount?: number;
  tail?: string;
}

/** La phrase d'accueil : ce qui demande une décision aujourd'hui, sinon une bonne nouvelle vérifiable. */
export function heroMessage(facts: { invoiceCount: number; overdueCount: number; overdueAmount: number; pendingAmount: number }): HeroMessage {
  const { invoiceCount, overdueCount, overdueAmount, pendingAmount } = facts;
  if (overdueCount > 0) {
    const verb = overdueCount > 1 ? "ont dépassé leur échéance" : "a dépassé son échéance";
    return { sentence: `${capitalize(countInWords(overdueCount))} facture${plural(overdueCount)} ${verb}.`, amount: overdueAmount, tail: "à récupérer." };
  }
  if (pendingAmount > 0) return { sentence: "Aucune facture en retard.", amount: pendingAmount, tail: "à recevoir, dans les délais." };
  if (invoiceCount > 0) return { sentence: "Toutes vos factures sont réglées." };
  return { sentence: "Créez votre première facture : vos encaissements s'afficheront ici." };
}

export interface PeriodText {
  /** Bouton de choix : « 30 derniers jours ». */
  title: string;
  /** Suite d'un intitulé : « Encaissé sur 30 jours ». */
  scope: string;
  /** Terme de la comparaison : « en un mois ». Absent sans période comparable. */
  than?: string;
  /** Nom de cette période comparable : « Les 30 jours d'avant ». */
  previous?: string;
}

const isFullYear = (b: PeriodBounds) => b.start.slice(4) === "-01-01" && b.end === `${b.start.slice(0, 4)}-12-31`;

export function periodText(range: DashboardRange, custom: PeriodBounds, todayIso: string): PeriodText {
  const year = todayIso.slice(0, 4);
  switch (range) {
    case "month":
      return { title: "30 derniers jours", scope: "sur 30 jours", than: "en un mois", previous: "Les 30 jours d'avant" };
    case "quarter":
      return { title: "13 dernières semaines", scope: "sur 13 semaines", than: "en trois mois", previous: "Les 13 semaines d'avant" };
    case "year":
      return { title: `Année ${year}`, scope: `en ${year}`, than: "que l'an dernier", previous: "L'an dernier, à la même date" };
    case "all":
      return { title: "Toutes les années", scope: "au total" };
    default:
      return isFullYear(custom)
        ? { title: `Exercice ${custom.start.slice(0, 4)}`, scope: `en ${custom.start.slice(0, 4)}` }
        : { title: `Du ${formatDate(custom.start)} au ${formatDate(custom.end)}`, scope: "sur la période" };
  }
}

const BUCKET_HINT = { day: "Jour par jour", week: "Semaine par semaine", month: "Mois par mois", year: "Année par année" } as const;

/**
 * Durées proposées par le graphique, la première affichée d'office. Une période courte se lit jour par jour : la
 * tendance des douze derniers mois passe devant, la période reste à un clic.
 */
export function chartScopes(data: Pick<DashboardData, "trendSeries" | "cashflowSeries">, range: DashboardRange, custom: PeriodBounds, todayIso: string) {
  const { bucket } = resolveDashboardPeriod(range, custom, todayIso);
  const period = {
    id: `period:${range}:${range === "custom" ? `${custom.start}:${custom.end}` : ""}`,
    label: periodText(range, custom, todayIso).title,
    hint: BUCKET_HINT[bucket],
    points: data.cashflowSeries,
    columns: bucket === "day",
  };
  if (range !== "month" || data.trendSeries.length < TREND_MIN_POINTS) return [period];
  const months = data.trendSeries.length;
  return [{ id: "trend", label: months === 12 ? "12 derniers mois" : `${months} derniers mois`, hint: BUCKET_HINT.month, points: data.trendSeries }, period];
}

export interface Comparison {
  direction: "up" | "down" | "same";
  difference: number;
  /** « de plus en un mois ». */
  text: string;
}

/** Écart avec la période précédente, en FCFA ; `null` quand il n'y a rien à comparer. */
export function compareWith(current: number, previous: number | null | undefined, than: string | undefined): Comparison | null {
  if (previous === null || previous === undefined || !than) return null;
  const difference = Math.round(current - previous);
  if (difference === 0) return { direction: "same", difference: 0, text: "Sans changement" };
  return {
    direction: difference > 0 ? "up" : "down",
    difference: Math.abs(difference),
    text: `${difference > 0 ? "de plus" : "de moins"} ${than}`,
  };
}

/** Une couleur fixe par compte, la même dans la trésorerie et les encaissements. */
export const ACCOUNT_TONE = { bank: "royal", mobile: "turquoise", cash: "ambre", other: "violet" } as const satisfies Record<LedgerAccountKey, string>;

export interface TreasuryPart {
  account: LedgerAccountKey;
  label: string;
  value: number;
  tone: (typeof ACCOUNT_TONE)[LedgerAccountKey];
}

/** Trésorerie regroupée par lieu où se trouve l'argent, dans un ordre fixe. */
export function treasuryParts(byMethod: Record<string, number> | undefined): TreasuryPart[] {
  const totals = new Map<LedgerAccountKey, number>();
  for (const [method, amount] of Object.entries(byMethod ?? {})) {
    const account = ledgerAccountOf(method);
    totals.set(account, (totals.get(account) ?? 0) + (Number(amount) || 0));
  }
  return (["bank", "mobile", "cash", "other"] as const)
    .filter((account) => Math.round(totals.get(account) ?? 0) !== 0)
    .map((account) => ({ account, label: LEDGER_ACCOUNT_LABELS[account], value: Math.round(totals.get(account)!), tone: ACCOUNT_TONE[account] }));
}

/** « Banque, Mobile Money, caisse ». */
export function joinLabels(labels: string[]): string {
  return labels.map((label, index) => (index === 0 || label === "Mobile Money" ? label : label.toLowerCase())).join(", ");
}

export interface Reminder {
  invoice: Invoice;
  remaining: number;
  received: number;
  daysLate: number;
}

/** Factures échues, le plus gros reste à payer d'abord : c'est la relance qui rapporte le plus. */
export function overdueReminders(invoices: Invoice[], creditNotes: CreditNote[], todayIso: string): Reminder[] {
  return (invoices ?? [])
    .filter((invoice) => {
      if (!isInvoicePendingPayment(invoice, creditNotes)) return false;
      return (invoice.status || "").toUpperCase() === "OVERDUE" || Boolean(invoice.dueDate && invoice.dueDate < todayIso);
    })
    .map((invoice) => ({
      invoice,
      remaining: getInvoiceNetRemaining(invoice, creditNotes),
      received: (invoice.payments || []).reduce((sum, payment) => sum + (payment.amount || 0), 0),
      daysLate: invoice.dueDate ? Math.max(0, daysBetween(invoice.dueDate, todayIso)) : 0,
    }))
    .sort((a, b) => b.remaining - a.remaining || b.daysLate - a.daysLate);
}

/** « Paiement enregistré : 500 000 FCFA sur FAC-128 » devient un titre et son détail. */
export function splitActivity(text: string): { title: string; detail?: string } {
  const at = text.indexOf(" : ");
  if (at < 3 || at > 60) return { title: text };
  const title = text.slice(0, at).trim();
  const raw = text.slice(at + 3).trim();
  // Les références internes (règlement, brouillon) n'aident pas à reconnaître l'action ; elles restent dans le journal.
  const detail = raw.replace(/\s*\((?:REG|DEP|REC|RMB)-[^)]*\)\s*$/, "").replace(/^BRO-[\dA-F]+$/i, "").trim();
  if (detail) return { title, detail };
  return { title: raw ? title : text };
}
