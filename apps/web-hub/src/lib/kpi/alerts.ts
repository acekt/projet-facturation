import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Évalue les règles d'alerte avant une lecture. Sans pg_cron, rien d'autre ne déclenche hub_evaluate_alerts (migration
 * 20261227120000, ADR-0104). ADR-0106 : appelée par toutes les pages qui comptent les alertes ; le centre de contrôle
 * affichait « Rien à traiter » tant que la page des alertes n'avait pas été ouverte. Un échec (migration absente)
 * n'empêche pas l'affichage.
 */
export async function evaluateAlerts(supabase: SupabaseClient): Promise<void> {
  const { error } = await supabase.rpc("hub_evaluate_alerts");
  if (error) console.warn("[evaluateAlerts] Évaluation des alertes impossible :", error.message);
}
