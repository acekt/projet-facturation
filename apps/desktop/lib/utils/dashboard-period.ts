import { getLocalTodayIso } from "@/lib/utils";
import { addDaysIso } from "@/lib/utils/iso-date";

/**
 * Périodes du tableau de bord (ADR-0106). Une période est un intervalle de dates EXPLICITE (bornes comprises, date
 * locale de Libreville), utilisé à la fois par les indicateurs et par les graphiques : la somme des points d'un
 * graphique est donc égale à l'indicateur affiché au-dessus.
 * Avant ce module, les indicateurs comparaient à `date('now')` (heure UTC, sans borne de fin) et les graphiques
 * comptaient 30 ou 84 jours : un encaissement pouvait être compté dans l'un et pas dans l'autre.
 */
export type DashboardRange = "month" | "quarter" | "year" | "all" | "custom";
export type SeriesBucket = "day" | "week" | "month" | "year";

export interface PeriodBounds {
  start: string;
  end: string;
}

export interface DashboardPeriodInfo {
  /** Intervalle affiché ; `null` = toutes les années. */
  current: PeriodBounds | null;
  /** Intervalle comparable qui précède (croissance) ; `null` = comparaison sans objet. */
  previous: PeriodBounds | null;
  bucket: SeriesBucket;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** « 30 jours » : aujourd'hui et les 29 jours qui précèdent. */
export const MONTH_WINDOW_DAYS = 30;
/** « Trimestre » : 13 semaines pleines, soit 13 points hebdomadaires. */
export const QUARTER_WINDOW_WEEKS = 13;

/** Nombre de jours couverts par un intervalle, bornes comprises. */
export function daysInBounds(b: PeriodBounds): number {
  const ms = Date.parse(`${b.end}T00:00:00Z`) - Date.parse(`${b.start}T00:00:00Z`);
  return Math.max(1, Math.round(ms / 86_400_000) + 1);
}

function bucketFor(b: PeriodBounds): SeriesBucket {
  const days = daysInBounds(b);
  if (days <= 62) return "day";
  if (days <= 731) return "month";
  return "year";
}

export function resolveDashboardPeriod(
  range: DashboardRange,
  custom?: { start?: string; end?: string },
  todayIso: string = getLocalTodayIso()
): DashboardPeriodInfo {
  if (range === "custom") {
    if (!custom?.start || !custom?.end || !ISO_DATE.test(custom.start) || !ISO_DATE.test(custom.end)) {
      throw new RangeError("Plage de dates personnalisée invalide");
    }
    const current = custom.start <= custom.end ? { start: custom.start, end: custom.end } : { start: custom.end, end: custom.start };
    return { current, previous: null, bucket: bucketFor(current) };
  }
  if (range === "all") return { current: null, previous: null, bucket: "year" };
  if (range === "year") {
    const year = Number(todayIso.slice(0, 4));
    return {
      current: { start: `${year}-01-01`, end: `${year}-12-31` },
      // Même avancement dans l'année précédente : comparer 3 mois à 12 mois annonçait toujours une chute.
      previous: { start: `${year - 1}-01-01`, end: `${year - 1}${todayIso.slice(4)}` },
      bucket: "month",
    };
  }
  const days = range === "quarter" ? QUARTER_WINDOW_WEEKS * 7 : MONTH_WINDOW_DAYS;
  const start = addDaysIso(todayIso, -(days - 1));
  return {
    current: { start, end: todayIso },
    previous: { start: addDaysIso(start, -days), end: addDaysIso(start, -1) },
    bucket: range === "quarter" ? "week" : "day",
  };
}

/** Le mois en cours et les onze précédents. */
export function trailingYearBounds(todayIso: string = getLocalTodayIso()): PeriodBounds {
  const [year, month] = todayIso.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 12, 1));
  return { start: start.toISOString().slice(0, 10), end: todayIso };
}

/** Filtre SQL d'un intervalle sur `<colonne>`. Les bornes sont validées (AAAA-MM-JJ) : aucune saisie libre. */
export function periodSql(column: string, bounds: PeriodBounds | null): string {
  if (!bounds) return "1=1";
  if (!ISO_DATE.test(bounds.start) || !ISO_DATE.test(bounds.end)) throw new RangeError("Bornes de période invalides");
  return `${column} >= '${bounds.start}' AND ${column} <= '${bounds.end}'`;
}

/** Croissance en % (une décimale) ; `null` si la période précédente est vide ou sans objet. */
export function growthPercent(current: number, previous: number): number | null {
  if (!(previous > 0)) return null;
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

type KeyedTotal = { keyStr: string; total: number };
type KeyedLedger = { keyStr: string; income: number; expense: number };

export interface DashboardSeriesPoint {
  date: string;
  label: string;
  /** Entrées de trésorerie (livre des comptes, à défaut paiements). */
  income: number;
  expense: number;
  /** Facturé (hors brouillons et factures annulées). */
  revenue: number;
  /** Paiements clients encaissés, dans le périmètre de l'utilisateur. */
  collected: number;
}

const MONTHS_SHORT = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const dayLabel = (iso: string) =>
  new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "short", timeZone: "UTC" }).format(new Date(`${iso}T00:00:00Z`));

/**
 * Construit les points du graphique. `bounds` est toujours fourni : pour « toutes les années », l'appelant passe
 * l'intervalle réellement couvert par les données. Les mois à venir sans activité ne sont pas tracés.
 */
export function buildDashboardSeries(
  bounds: PeriodBounds,
  bucket: SeriesBucket,
  rows: { payments: KeyedTotal[]; ledger: KeyedLedger[]; invoiced: KeyedTotal[] },
  todayIso: string = getLocalTodayIso()
): DashboardSeriesPoint[] {
  const paid = new Map(rows.payments.map((r) => [r.keyStr, r.total]));
  const ledger = new Map(rows.ledger.map((r) => [r.keyStr, r]));
  const billed = new Map(rows.invoiced.map((r) => [r.keyStr, r.total]));
  const at = (key: string) => {
    const collected = paid.get(key) || 0;
    const l = ledger.get(key);
    return { income: Math.max(l?.income || 0, collected), expense: l?.expense || 0, revenue: billed.get(key) || 0, collected };
  };
  const points: DashboardSeriesPoint[] = [];

  if (bucket === "day" || bucket === "week") {
    const step = bucket === "week" ? 7 : 1;
    for (let start = bounds.start; start <= bounds.end; start = addDaysIso(start, step)) {
      const sum = { income: 0, expense: 0, revenue: 0, collected: 0 };
      let last = start;
      for (let i = 0; i < step; i++) {
        const day = addDaysIso(start, i);
        if (day > bounds.end) break;
        const p = at(day);
        sum.income += p.income; sum.expense += p.expense; sum.revenue += p.revenue; sum.collected += p.collected;
        last = day;
      }
      points.push({ date: last, label: dayLabel(last), ...sum });
    }
    return points;
  }

  if (bucket === "month") {
    const sameYear = bounds.start.slice(0, 4) === bounds.end.slice(0, 4);
    const currentMonth = todayIso.slice(0, 7);
    let [y, m] = bounds.start.split("-").map(Number);
    const [endY, endM] = bounds.end.split("-").map(Number);
    while (y < endY || (y === endY && m <= endM)) {
      const key = `${y}-${String(m).padStart(2, "0")}`;
      const p = at(key);
      const emptyFuture = key > currentMonth && !p.income && !p.expense && !p.revenue && !p.collected;
      if (!emptyFuture) points.push({ date: key, label: sameYear ? MONTHS_SHORT[m - 1] : `${MONTHS_SHORT[m - 1]} ${String(y).slice(-2)}`, ...p });
      m++;
      if (m > 12) { m = 1; y++; }
    }
    return points;
  }

  for (let y = Number(bounds.start.slice(0, 4)); y <= Number(bounds.end.slice(0, 4)); y++) {
    points.push({ date: String(y), label: String(y), ...at(String(y)) });
  }
  return points;
}

/** Retire les mois qui précèdent la première activité : une entreprise récente ne commence pas par une ligne de zéros. */
export function fromFirstActivity<T extends Pick<DashboardSeriesPoint, "income" | "expense" | "revenue" | "collected">>(points: T[]): T[] {
  const first = points.findIndex((p) => p.income !== 0 || p.expense !== 0 || p.revenue !== 0 || p.collected !== 0);
  return first < 0 ? [] : points.slice(first);
}

/** Montant abrégé des axes de graphique : 1 500 000 → « 1,5 M ». */
export function formatCompactAmount(value: number, decimals: number = 1): string {
  if (Math.abs(value) < 1000) return String(value);
  return new Intl.NumberFormat("fr-FR", { notation: "compact", compactDisplay: "short", maximumFractionDigits: decimals }).format(value);
}

export { amountAxis } from "@workspace/ui/lib/amount-axis";
