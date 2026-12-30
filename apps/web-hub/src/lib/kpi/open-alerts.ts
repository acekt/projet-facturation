import { cache } from "react";
import { unstable_cache } from "next/cache";
import { createAdminClient } from "@/utils/supabase/admin";
import { requireSuperadmin } from "@/lib/auth/dal";
import { ALERT_COLUMNS, byUrgency, evaluateAlerts, toAlert, type AlertItem } from "@/lib/kpi/alerts";
import { fetchAll } from "@/lib/kpi/fetch-all";

async function fetchOpenAlertsRaw(): Promise<AlertItem[]> {
  await evaluateAlerts();
  const supabase = createAdminClient();
  const now = Date.now();
  const rows = await fetchAll<any>("alertes ouvertes", (from, to, count) =>
    supabase.from("alerts").select(ALERT_COLUMNS, count).eq("status", "open").order("created_at", { ascending: false }).order("id").range(from, to));
  return rows.map((row) => toAlert(row, now)).sort(byUrgency);
}

const getCachedOpenAlerts = unstable_cache(fetchOpenAlertsRaw, ["hub-open-alerts"], { revalidate: 30, tags: ["hub-kpis"] });

/** Alertes que personne n'a prises en charge : la cloche, le menu et le centre de contrôle comptent les mêmes. */
export const getOpenAlerts = cache(async (): Promise<AlertItem[]> => {
  await requireSuperadmin();
  return getCachedOpenAlerts();
});
