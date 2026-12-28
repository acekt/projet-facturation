import { stripTechnicalSuffix } from "@/lib/utils/document-number";
import { getLocalTodayIso, parseDateInputToIso } from "@/lib/utils";
import { listActivityYears } from "@/lib/utils/activity-years";
import type { LedgerEntry, LedgerFilters } from "@/lib/repositories/LedgerRepository";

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
