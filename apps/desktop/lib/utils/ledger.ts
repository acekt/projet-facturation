import { stripTechnicalSuffix } from "@/lib/utils/document-number";
import { formatDate, getLocalTodayIso, parseDateInputToIso } from "@/lib/utils";
import { listActivityYears } from "@/lib/utils/activity-years";
import { matchesSearch, normalizeText } from "@/lib/utils/text";
import type { LedgerEntry, LedgerFilters, LedgerMonthlyNet, LedgerSummary } from "@/lib/repositories/LedgerRepository";

/** Règles communes du livre des comptes (ADR-0106) : période, filtres, références et justificatifs. */

export type LedgerType = "IN" | "OUT";

/** `year` et `month` valent « all » pour ne pas filtrer ; un mois n'a de sens qu'avec une année ; `day` prime sur eux. */
export interface LedgerPeriod {
  year: string;
  month: string;
  day: string;
}

export interface LedgerView {
  period: LedgerPeriod;
  type: "ALL" | LedgerType;
  category: string;
  search: string;
}

export const ALL_CATEGORIES = "all";

export const MONTHS_FR = [
  "Janvier", "Février", "Mars", "Avril", "Mai", "Juin",
  "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre",
].map((label, i) => ({ value: String(i + 1).padStart(2, "0"), label }));

export function currentMonthPeriod(todayIso: string = getLocalTodayIso()): LedgerPeriod {
  return { year: todayIso.slice(0, 4), month: todayIso.slice(5, 7), day: "" };
}

export const ALL_TIME: LedgerPeriod = { year: "all", month: "all", day: "" };

export const DEFAULT_LEDGER_VIEW = (todayIso?: string): LedgerView => ({
  period: currentMonthPeriod(todayIso),
  type: "ALL",
  category: ALL_CATEGORIES,
  search: "",
});

/** Période précédente ou suivante, d'un mois ou d'une année selon ce qui est affiché. `null` si tout est affiché. */
export function shiftPeriod(period: LedgerPeriod, step: 1 | -1): LedgerPeriod | null {
  if (period.year === "all") return null;
  const year = Number(period.year);
  if (period.month === "all") return { year: String(year + step), month: "all", day: "" };
  const index = year * 12 + (Number(period.month) - 1) + step;
  return { year: String(Math.floor(index / 12)), month: String((index % 12) + 1).padStart(2, "0"), day: "" };
}

/** « 28 décembre 2026 », « décembre 2026 », « année 2026 » ou « toutes les dates ». */
export function describePeriod({ year, month, day }: LedgerPeriod): string {
  const monthName = (value: string) => MONTHS_FR[Number(value) - 1]?.label.toLowerCase() ?? value;
  if (day) return `${Number(day.slice(8, 10))} ${monthName(day.slice(5, 7))} ${day.slice(0, 4)}`;
  if (year === "all") return "toutes les dates";
  return month === "all" ? `année ${year}` : `${monthName(month)} ${year}`;
}

/** Premier et dernier jour affichés ; `null` si toutes les dates le sont. */
export function ledgerPeriodBounds({ year, month, day }: LedgerPeriod): { start: string; end: string } | null {
  if (day) return { start: day, end: day };
  if (year === "all") return null;
  if (month === "all") return { start: `${year}-01-01`, end: `${year}-12-31` };
  const lastDay = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return { start: `${year}-${month}-01`, end: `${year}-${month}-${String(lastDay).padStart(2, "0")}` };
}

export function toLedgerFilters({ period, type, category, search }: LedgerView): Omit<LedgerFilters, "tenantId"> {
  const filters: Omit<LedgerFilters, "tenantId"> = {};
  if (period.day) {
    filters.startDate = period.day;
    filters.endDate = period.day;
  } else if (period.year !== "all") {
    if (period.month === "all") {
      filters.startDate = `${period.year}-01-01`;
      filters.endDate = `${period.year}-12-31`;
    } else {
      filters.month = `${period.year}-${period.month}`;
    }
  }
  if (type !== "ALL") filters.type = type;
  if (category !== ALL_CATEGORIES) filters.category = category;
  if (search.trim()) filters.search = search.trim();
  return filters;
}

/** Clé de la réponse gardée en mémoire. Le chargement initial utilise la même : elle ne peut plus diverger. */
export function ledgerCacheKey(view: LedgerView): string {
  return JSON.stringify(toLedgerFilters(view));
}

/** Années proposées : celles des écritures, l'année en cours et l'année affichée. */
export function ledgerYears(range: { first?: string | null; last?: string | null } | null | undefined, selected: string): string[] {
  const years = listActivityYears([range?.first, range?.last]);
  return selected === "all" || years.includes(selected)
    ? years
    : [...years, selected].sort((a, b) => Number(b) - Number(a));
}

/** Texte d'une écriture sans le suffixe technique des numéros de document (« FAC-012/GM/2026-E8EA »). */
export const cleanLedgerText = stripTechnicalSuffix;

/** Écriture créée par une facture, un paiement ou un avoir : elle se corrige depuis ce document, jamais ici. */
export function isLinkedLedgerEntry(entry: Pick<LedgerEntry, "linkedInvoiceId" | "linkedPaymentId">): boolean {
  return Boolean(entry.linkedInvoiceId || entry.linkedPaymentId);
}

export function generateLedgerReference(type: LedgerType, dateStr?: string): string {
  const [year, month, day] = (parseDateInputToIso(dateStr) || getLocalTodayIso()).split("-");
  return `${type === "IN" ? "REC" : "DEP"}-${day}${month}${year}-${Math.floor(1000 + Math.random() * 9000)}`;
}

/** Nom du fichier téléchargé, avec la vraie extension de l'image (tout était enregistré en « .png »). */
export function proofFileName(entry: Pick<LedgerEntry, "id" | "reference">, dataUrl: string): string {
  const mime = /^data:image\/([a-z0-9.+-]+)/i.exec(dataUrl)?.[1]?.toLowerCase() ?? "png";
  const extension = mime === "jpeg" ? "jpg" : mime;
  const base = cleanLedgerText(entry.reference).replace(/[^\p{L}\p{N}_-]+/gu, "-").replace(/^-+|-+$/g, "") || entry.id.slice(0, 8);
  return `Justificatif_${base}.${extension}`;
}

export const INCOME_CATEGORIES = [
  "Ventes & Facturation",
  "Prestation de services",
  "Apport en compte courant",
  "Subvention / Aide",
  "Autre recette",
];

export const EXPENSE_CATEGORIES = [
  "Loyer & Charges",
  "Électricité & Eau",
  "Internet & Télécom",
  "Transport & Carburant",
  "Fournitures & Matériel",
  "Salaires & Rémunérations",
  "Impôts & Taxes",
  "Approvisionnement Stock",
  "Maintenance & Réparations",
  "Autre dépense",
];

export const defaultLedgerCategory = (type: LedgerType) => (type === "IN" ? "Ventes & Facturation" : "Fournitures & Matériel");

/** Recherche sans tenir compte des accents ni de la casse, sur ce que la liste et la fiche affichent. */
export function matchesLedgerSearch(entry: LedgerEntry, search: string): boolean {
  return matchesSearch(search, entry.description, entry.reference, entry.counterparty, entry.category, entry.paymentMethod, entry.date, formatDate(entry.date));
}

export function summarizeLedger(entries: readonly LedgerEntry[]): LedgerSummary {
  const summary: LedgerSummary = { totalIn: 0, totalOut: 0, netBalance: 0, countIn: 0, countOut: 0, byCategory: {}, byPaymentMethod: {} };
  for (const entry of entries) {
    const amount = Number(entry.amount) || 0;
    if (entry.type === "IN") {
      summary.totalIn += amount;
      summary.countIn += 1;
    } else {
      summary.totalOut += amount;
      summary.countOut += 1;
    }
    summary.byCategory[entry.category] = (summary.byCategory[entry.category] || 0) + amount;
    summary.byPaymentMethod[entry.paymentMethod] = (summary.byPaymentMethod[entry.paymentMethod] || 0) + (entry.type === "IN" ? amount : -amount);
  }
  summary.netBalance = summary.totalIn - summary.totalOut;
  return summary;
}

/** Où l'argent est rangé : la banque, le téléphone, la caisse. */
export type LedgerAccountKey = "bank" | "mobile" | "cash" | "other";

export const LEDGER_ACCOUNT_LABELS: Record<LedgerAccountKey, string> = {
  bank: "Banque",
  mobile: "Mobile Money",
  cash: "Caisse",
  other: "Autres règlements",
};

/**
 * Compte d'un mode de règlement, d'après son nom : la même règle dans le livre des comptes et le tableau de bord. Un mode
 * ajouté par l'entreprise et non reconnu va dans « Autres règlements ».
 */
export function ledgerAccountOf(paymentMethod: string | null | undefined): LedgerAccountKey {
  const name = normalizeText(paymentMethod);
  if (/mobile|money|airtel|moov|momo|flooz|libertis/.test(name)) return "mobile";
  if (/virement|banque|bancaire|cheque|carte|prelevement/.test(name)) return "bank";
  if (/espece|caisse|cash|liquide|comptant/.test(name)) return "cash";
  return "other";
}

/** Écritures de la liste, d'après les réglages de la page. L'ordre reçu est conservé. */
export function filterLedgerEntries(
  entries: readonly LedgerEntry[],
  { type, account, category, search }: { type: "ALL" | LedgerType; account: "all" | LedgerAccountKey; category: string; search: string }
): LedgerEntry[] {
  const query = search.trim();
  return entries.filter(
    (entry) =>
      (type === "ALL" || entry.type === type) &&
      (account === "all" || ledgerAccountOf(entry.paymentMethod) === account) &&
      (category === ALL_CATEGORIES || entry.category === category) &&
      (!query || matchesLedgerSearch(entry, query))
  );
}

export interface LedgerAccount {
  key: LedgerAccountKey;
  /** Entrées moins sorties depuis la première écriture. */
  balance: number;
  /** Modes de règlement de ce compte, le plus gros solde d'abord. */
  methods: Array<{ name: string; balance: number }>;
  /** Solde à la fin de chacun des derniers mois, le mois en cours compris. */
  trend: number[];
}

const MAIN_ACCOUNTS: readonly LedgerAccountKey[] = ["bank", "mobile", "cash"];

/** Mois « AAAA-MM » qui précède de `back` mois celui de `todayIso`. */
function monthBack(todayIso: string, back: number): string {
  const index = Number(todayIso.slice(0, 4)) * 12 + Number(todayIso.slice(5, 7)) - 1 - back;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Soldes d'aujourd'hui. Les trois comptes habituels sont toujours là, même à zéro ; « Autres règlements » seulement s'il sert. */
export function buildLedgerAccounts(rows: readonly LedgerMonthlyNet[], todayIso: string, months = 12): LedgerAccount[] {
  const steps = Array.from({ length: months }, (_, i) => monthBack(todayIso, months - 1 - i));
  const of = (key: LedgerAccountKey): LedgerAccount => {
    const own = rows.filter((row) => ledgerAccountOf(row.paymentMethod) === key);
    const methods = new Map<string, number>();
    for (const row of own) methods.set(row.paymentMethod, (methods.get(row.paymentMethod) ?? 0) + row.net);
    return {
      key,
      balance: own.reduce((sum, row) => sum + row.net, 0),
      methods: [...methods].map(([name, balance]) => ({ name, balance })).sort((a, b) => b.balance - a.balance),
      trend: steps.map((month) => own.reduce((sum, row) => (row.month <= month ? sum + row.net : sum), 0)),
    };
  };
  const other = of("other");
  return [...MAIN_ACCOUNTS.map(of), ...(other.methods.length > 0 ? [other] : [])];
}

/** Dépenses par catégorie, la plus forte d'abord ; au-delà de `limit`, le reste est réuni (`category: null`). */
export function expensesByCategory(entries: readonly LedgerEntry[], limit = 5): { total: number; parts: Array<{ category: string | null; amount: number; merged: number }> } {
  const totals = new Map<string, number>();
  for (const entry of entries) {
    if (entry.type === "OUT") totals.set(entry.category, (totals.get(entry.category) ?? 0) + (Number(entry.amount) || 0));
  }
  const sorted = [...totals].sort((a, b) => b[1] - a[1]);
  // Une seule catégorie en trop : on l'affiche plutôt que de la remplacer par « une autre catégorie ».
  const shown = sorted.length <= limit + 1 ? sorted : sorted.slice(0, limit);
  const rest = sorted.slice(shown.length);
  const parts = shown.map(([category, amount]) => ({ category: category as string | null, amount, merged: 1 }));
  if (rest.length > 0) parts.push({ category: null, amount: rest.reduce((sum, [, amount]) => sum + amount, 0), merged: rest.length });
  return { total: sorted.reduce((sum, [, amount]) => sum + amount, 0), parts };
}

/**
 * Ce qu'on lit d'abord sur une ligne : le client pour un règlement de facture, le libellé pour une écriture saisie à la main ;
 * la précision dit le reste.
 */
export function ledgerEntryTitle(entry: Pick<LedgerEntry, "description" | "counterparty" | "category" | "linkedInvoiceId" | "linkedPaymentId">): { title: string; detail: string } {
  const label = cleanLedgerText(entry.description);
  const who = entry.counterparty?.trim() || "";
  if (isLinkedLedgerEntry(entry) && who) return { title: who, detail: label || entry.category };
  return { title: label || entry.category || "Sans libellé", detail: [label ? entry.category : "", who].filter(Boolean).join(", ") };
}
