import { formatLongDate, formatNumber, plural } from "@/lib/format";
import type { AlertItem } from "@/lib/kpi/alerts";
import { isOperational, type LicenceState } from "@/lib/kpi/rules";
import type { TenantListItem } from "@/lib/kpi/tenant360";
import { capitalize, countInWords } from "@workspace/ui/lib/french";

/**
 * « À traiter aujourd'hui » (ADR-0109) : une ligne par entreprise, avec son point le plus urgent. La liste réunit les
 * alertes que personne n'a prises en charge et ce que les alertes ne disent pas encore (période de grâce, essai qui se
 * termine, quota atteint). Prendre une alerte en charge retire donc son entreprise de la liste.
 */
export type AttentionKind = "blocked" | "grace" | "errors" | "renewal" | "trial" | "silent" | "other" | "quota";

export interface AttentionItem {
  tenantId: string;
  name: string;
  kind: AttentionKind;
  /** Ce qui se passe : « Licence échue depuis 3 jours ». */
  reason: string;
  /** Mot de la pastille : « Bloquée », « Dans 2 jours ». */
  status: string;
  /** Les autres points de la même entreprise, du plus urgent au moins urgent. */
  others: string[];
  licence: LicenceState;
}

/** Ce qui se termine dans la semaine se prépare aujourd'hui, même avant l'alerte. */
const SOON_DAYS = 7;
/** Au-delà, une entreprise arrêtée n'est plus une urgence du jour : elle reste dans la liste des entreprises expirées. */
const RECENTLY_BLOCKED_DAYS = 30;

type TenantForAttention = Pick<TenantListItem, "id" | "name" | "status" | "licence" | "usersCount" | "devicesCount"> &
  Partial<Pick<TenantListItem, "maxUsers" | "maxDevices">>;
type AlertForAttention = Pick<AlertItem, "tenantId" | "metric" | "title" | "message">;
interface Point { kind: AttentionKind; rank: number; order: number; reason: string; status: string }

const sentence = (message: string) => message.replace(/\.$/, "");

function endedText(trial: boolean, daysLeft: number | null): string {
  const ended = trial ? "Essai terminé" : "Licence échue";
  if (daysLeft === null || daysLeft > 0) return trial ? "Essai terminé" : "Licence expirée";
  return daysLeft === 0 ? `${ended} aujourd'hui` : `${ended} depuis ${plural(-daysLeft, "jour")}`;
}

function quotaPoint(tenant: TenantForAttention): Point | null {
  const full = ([
    [tenant.devicesCount, tenant.maxDevices, "poste"],
    [tenant.usersCount, tenant.maxUsers, "utilisateur"],
  ] as const).filter(([used, max]) => max != null && (used > max || (used === max && max > 1)));
  if (full.length === 0) return null;
  return {
    kind: "quota",
    rank: 7,
    order: 0,
    reason: full.map(([used, max, word]) => `${plural(used, word)} sur ${formatNumber(max)}`).join(" et "),
    status: full.some(([used, max]) => used > (max ?? 0)) ? "Quota dépassé" : "Quota atteint",
  };
}

function pointsOf(tenant: TenantForAttention, alerts: AlertForAttention[]): Point[] {
  const { state, deadline, daysLeft } = tenant.licence;
  const trial = tenant.status === "trial";
  const expiryAlert = alerts.some((a) => a.metric === "days_before_expiry");
  const points: Point[] = [];

  if (state === "expired" && (expiryAlert || daysLeft === null || daysLeft >= -RECENTLY_BLOCKED_DAYS)) {
    points.push({ kind: "blocked", rank: 0, order: -(daysLeft ?? -RECENTLY_BLOCKED_DAYS), reason: endedText(trial, daysLeft), status: "Bloquée" });
  }
  if (state === "grace") points.push({ kind: "grace", rank: 1, order: daysLeft ?? 0, reason: endedText(trial, daysLeft), status: "Période de grâce" });
  if ((state === "active" || state === "trial") && daysLeft !== null && (daysLeft <= SOON_DAYS || expiryAlert)) {
    const soon = daysLeft <= SOON_DAYS;
    const last = daysLeft <= 0;
    const days = plural(daysLeft, "jour");
    points.push(
      trial
        ? { kind: "trial", rank: soon ? 4 : 6, order: daysLeft, reason: `Essai jusqu'au ${formatLongDate(deadline)}`, status: last ? "Dernier jour" : `Reste ${days}` }
        : { kind: "renewal", rank: soon ? 3 : 6, order: daysLeft, reason: `Licence à prolonger avant le ${formatLongDate(deadline)}`, status: last ? "Aujourd'hui" : `Dans ${days}` },
    );
  }
  for (const alert of alerts) {
    if (alert.metric === "days_before_expiry") continue;
    if (alert.metric === "sync_errors_count") points.push({ kind: "errors", rank: 2, order: 0, reason: sentence(alert.message), status: "En erreur" });
    else if (alert.metric === "days_since_last_sync") points.push({ kind: "silent", rank: 5, order: 0, reason: sentence(alert.message), status: "À appeler" });
    else points.push({ kind: "other", rank: 5, order: 1, reason: alert.title, status: "À vérifier" });
  }
  const quota = isOperational(state) ? quotaPoint(tenant) : null;
  if (quota) points.push(quota);

  return points.sort((a, b) => a.rank - b.rank || a.order - b.order);
}

export interface Attention {
  items: AttentionItem[];
  /** Entreprises en service qui ne demandent rien. */
  fine: number;
  total: number;
}

/** Une entreprise suspendue l'est par décision : elle n'attend rien, elle n'est donc pas dans la liste. */
export function attentionOf(tenants: TenantForAttention[], openAlerts: AlertForAttention[]): Attention {
  const alertsOf = new Map<string, AlertForAttention[]>();
  for (const alert of openAlerts) {
    if (alert.tenantId) alertsOf.set(alert.tenantId, [...(alertsOf.get(alert.tenantId) ?? []), alert]);
  }
  const found: Array<{ item: AttentionItem; main: Point }> = [];
  let fine = 0;
  for (const tenant of tenants) {
    if (tenant.licence.state === "suspended") continue;
    const [main, ...others] = pointsOf(tenant, alertsOf.get(tenant.id) ?? []);
    if (!main) {
      if (isOperational(tenant.licence.state)) fine += 1;
      continue;
    }
    found.push({
      main,
      item: { tenantId: tenant.id, name: tenant.name, kind: main.kind, reason: main.reason, status: main.status, others: others.map((o) => o.reason), licence: tenant.licence },
    });
  }
  found.sort((a, b) => a.main.rank - b.main.rank || a.main.order - b.main.order || a.item.name.localeCompare(b.item.name, "fr"));
  return { items: found.map((f) => f.item), fine, total: tenants.length };
}

/** Phrase d'accueil du centre de contrôle : l'essentiel d'abord (`lead`, mis en avant), puis le reste du parc. */
export function attentionSentence({ items, fine, total }: Attention): { lead: string; main: string; rest: string } {
  if (total === 0) return { lead: "", main: "Aucune entreprise inscrite pour le moment.", rest: "Ajoutez la première pour relier ses postes." };
  const waiting = items.length;
  if (waiting === 0) {
    const rest = fine === 0 ? "" : fine === 1 ? "L'entreprise en service travaille normalement." : `Les ${formatNumber(fine)} entreprises en service travaillent normalement.`;
    return { lead: "", main: "Aucune entreprise n'a besoin de vous aujourd'hui.", rest };
  }
  const lead = waiting === 1 ? "Une entreprise" : `${capitalize(countInWords(waiting, "f"))} entreprises`;
  const main = waiting === 1 ? "a besoin de vous." : "ont besoin de vous.";
  // « Les autres » ne compte pas les entreprises arrêtées : la phrase le dit quand il y en a.
  const everyone = fine === total - waiting;
  if (fine === 0) return { lead, main, rest: "" };
  if (fine === 1) return { lead, main, rest: everyone ? "L'autre travaille normalement." : "L'autre entreprise en service travaille normalement." };
  return { lead, main, rest: `Les ${formatNumber(fine)} autres${everyone ? "" : " en service"} travaillent normalement.` };
}
