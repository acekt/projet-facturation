import { cache } from "react";
import { createAdminClient } from "@/utils/supabase/admin";
import { licenceState } from "@/lib/kpi/rules";
import { alertText, type AlertMetadata } from "@/lib/labels";

/**
 * Évalue les règles d'alerte avant une lecture. Sans pg_cron, rien d'autre ne déclenche hub_evaluate_alerts (migration
 * 20261227120000, ADR-0104). ADR-0106 : appelée par toutes les pages qui comptent les alertes ; le centre de contrôle
 * affichait « Rien à traiter » tant que la page des alertes n'avait pas été ouverte. Un échec (migration absente)
 * n'empêche pas l'affichage. Une seule évaluation par affichage : la cloche et la page comptent toutes deux les alertes.
 */
export const evaluateAlerts = cache(async (): Promise<void> => {
  const { error } = await createAdminClient().rpc("hub_evaluate_alerts");
  if (error) console.warn("[evaluateAlerts] Évaluation des alertes impossible :", error.message);
});

export type AlertSeverity = "info" | "warning" | "critical";

export interface AlertItem {
  id: string;
  title: string;
  message: string;
  severity: AlertSeverity;
  status: "open" | "acknowledged" | "resolved";
  /** Règle à l'origine de l'alerte : `sync_errors_count`, `days_since_last_sync`, `days_before_expiry`. */
  metric: string | null;
  measure: number | null;
  tenantId: string | null;
  tenantName: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export const ALERT_COLUMNS =
  "id, title, message, severity, status, tenant_id, created_at, resolved_at, metadata, tenants(name, status, license_expires_at, trial_ends_at)";

/**
 * Mesure à afficher. Une alerte en cours est recalculée à la lecture : « Échéance dans 5 jours », enregistré au
 * déclenchement, restait affiché tel quel des semaines plus tard. Une alerte clôturée garde sa mesure d'origine.
 */
function currentMeasure(alert: any, now: number): number {
  const m = (alert.metadata || {}) as AlertMetadata;
  const recorded = Number(m.current_value ?? NaN);
  if (alert.status === "resolved") return recorded;
  if (m.metric_name === "days_before_expiry" && alert.tenants) {
    const t = alert.tenants;
    return licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now).daysLeft ?? recorded;
  }
  // Tant que l'alerte est en cours, aucune synchronisation n'est arrivée depuis (sinon elle aurait été clôturée).
  if (m.metric_name === "days_since_last_sync") return recorded + Math.max(0, Math.floor((now - new Date(alert.created_at).getTime()) / 86_400_000));
  return recorded;
}

/** Ligne de la table `alerts` (colonnes `ALERT_COLUMNS`) telle que l'écran l'affiche. */
export function toAlert(row: any, now: number): AlertItem {
  const measure = currentMeasure(row, now);
  return {
    id: row.id,
    ...alertText(row, measure),
    severity: row.severity,
    status: row.status,
    metric: (row.metadata as AlertMetadata | null)?.metric_name ?? null,
    measure: Number.isFinite(measure) ? measure : null,
    tenantId: row.tenant_id ?? null,
    tenantName: row.tenants?.name || null,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at ?? null,
  };
}

const URGENCY: Record<AlertSeverity, number> = { critical: 0, warning: 1, info: 2 };

/** La plus grave d'abord, puis la plus récente. */
export const byUrgency = (a: AlertItem, b: AlertItem) =>
  (URGENCY[a.severity] ?? 3) - (URGENCY[b.severity] ?? 3) || String(b.createdAt).localeCompare(String(a.createdAt));
