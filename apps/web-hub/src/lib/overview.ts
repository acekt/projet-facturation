import type { Tone } from "@workspace/ui/components/icon-tile";
import { plural } from "@/lib/format";
import { isOperational, isToRenew, monthlyPrice, tenantMonthlyRevenue } from "@/lib/kpi/rules";
import type { TenantListItem } from "@/lib/kpi/tenant360";
import { deadlineText } from "@/lib/labels";

/** Chiffres du centre de contrôle tirés de la liste des entreprises (ADR-0109). */

type TenantForPlans = Pick<TenantListItem, "status" | "licence" | "planId" | "planName" | "priceXaf" | "billingPeriod">;

export interface PlanShare {
  id: string;
  name: string;
  tone: Tone;
  /** Entreprises en service sur cette formule. */
  tenants: number;
  /** Revenu mensuel de ses entreprises clientes. */
  monthlyXaf: number;
}

const NO_PLAN = "sans-formule";
/** Couleur donnée dans l'ordre du catalogue : une formule garde la sienne quel que soit son nombre d'abonnés. */
const PLAN_TONES: readonly Tone[] = ["royal", "violet", "turquoise"];

/** Formules utilisées : les payantes par prix croissant, puis l'essai et les gratuites, puis « Sans formule ». */
export function planShares(tenants: TenantForPlans[]): PlanShare[] {
  const byPlan = new Map<string, Omit<PlanShare, "tone"> & { price: number }>();
  for (const t of tenants) {
    if (!isOperational(t.licence.state)) continue;
    const id = t.planId ?? NO_PLAN;
    const share = byPlan.get(id) ?? { id, name: t.planName ?? "Sans formule", tenants: 0, monthlyXaf: 0, price: monthlyPrice(t.priceXaf, t.billingPeriod) || t.priceXaf };
    share.tenants += 1;
    share.monthlyXaf += tenantMonthlyRevenue(t.status, t.licence.state, { price_xaf: t.priceXaf, billing_period: t.billingPeriod });
    byPlan.set(id, share);
  }
  const rank = (s: { id: string; price: number }) => (s.id === NO_PLAN ? 2 : s.price === 0 ? 1 : 0);
  let paid = 0;
  return [...byPlan.values()]
    .sort((a, b) => rank(a) - rank(b) || a.price - b.price || a.name.localeCompare(b.name, "fr"))
    .map(({ price, ...share }) => ({
      ...share,
      monthlyXaf: Math.round(share.monthlyXaf),
      tone: share.id === NO_PLAN ? "neutre" : price === 0 ? "ambre" : (PLAN_TONES[paid++] ?? "neutre"),
    }));
}

/** Entreprises clientes en cours : celles dont l'abonnement compte dans le revenu mensuel. */
export const payingTenants = (tenants: TenantForPlans[]) =>
  tenants.filter((t) => tenantMonthlyRevenue(t.status, t.licence.state, { price_xaf: t.priceXaf, billing_period: t.billingPeriod }) > 0).length;

export interface Renewal {
  id: string;
  name: string;
  daysLeft: number;
  text: string;
}

/** Licences échues ou à échéance sous 30 jours, la plus pressante d'abord. */
export function renewalsOf(tenants: Pick<TenantListItem, "id" | "name" | "licence">[]): Renewal[] {
  return tenants
    .flatMap(({ id, name, licence }) => (licence.daysLeft !== null && isToRenew(licence) ? [{ id, name, daysLeft: licence.daysLeft, text: deadlineText(licence) }] : []))
    .sort((a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, "fr"));
}

/** « 2 échues, la prochaine dans 3 jours ». */
export function renewalSentence(renewals: Renewal[]): string {
  const late = renewals.filter((r) => r.daysLeft < 0).length;
  const next = renewals.find((r) => r.daysLeft >= 0);
  const upcoming = next ? `la prochaine ${next.daysLeft === 0 ? "aujourd'hui" : `dans ${plural(next.daysLeft, "jour")}`}` : "";
  if (late === 0) return next ? upcoming.charAt(0).toUpperCase() + upcoming.slice(1) : "Rien à préparer";
  return `${plural(late, "échue")}${upcoming && `, ${upcoming}`}`;
}
