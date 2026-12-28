"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { dbErrorMessage, unexpectedFailure, updateError } from "@/lib/db-error";
import { requireSuperadmin } from "@/lib/auth/dal";
import { logHubAudit } from "@/lib/audit";
import { dayEndIso, localDay } from "@/lib/format";
import { evaluateAlerts } from "@/lib/kpi/alerts";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";
import { licenceState } from "@/lib/kpi/rules";
import { ANNOUNCEMENT_LEVELS, alertText, type AlertMetadata } from "@/lib/labels";

export type AnnouncementState = "live" | "scheduled" | "ended" | "paused";

export interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  level: "info" | "warning" | "maintenance" | "critical";
  targetTenantId: string | null;
  targetTenantName: string | null;
  isActive: boolean;
  /** Ce que les postes voient vraiment : une annonce « active » dont la date de fin est passée est terminée. */
  state: AnnouncementState;
  startsAt: string;
  endsAt: string | null;
  createdAt: string;
}

export interface AlertItem {
  id: string;
  title: string;
  message: string;
  severity: "info" | "warning" | "critical";
  status: "open" | "acknowledged" | "resolved";
  tenantId: string | null;
  tenantName: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

export interface AnnouncementsAndAlertsData {
  summary: {
    activeAnnouncements: number;
    openAlerts: number;
    criticalAlerts: number;
    totalAlerts: number;
  };
  announcements: AnnouncementItem[];
  alerts: AlertItem[];
  tenants: Array<{ id: string; name: string }>;
}

function announcementState(a: { is_active: boolean; starts_at: string | null; ends_at: string | null }, now: number): AnnouncementState {
  if (a.ends_at && new Date(a.ends_at).getTime() < now) return "ended";
  if (!a.is_active) return "paused";
  return a.starts_at && new Date(a.starts_at).getTime() > now ? "scheduled" : "live";
}

/** Clôturées conservées à l'écran ; les alertes ouvertes ou prises en charge sont toujours toutes affichées. */
const RESOLVED_SHOWN = 200;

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

/**
 * Récupère la liste des annonces diffusées et le flux des alertes de supervision.
 */
export async function getAnnouncementsAndAlerts(): Promise<AnnouncementsAndAlertsData> {
  await requireSuperadmin();
  const supabase = createAdminClient();

  await evaluateAlerts(supabase);

  const now = Date.now();
  const ALERT_COLUMNS =
    "id, title, message, severity, status, tenant_id, created_at, resolved_at, metadata, tenants(name, status, license_expires_at, trial_ends_at)";
  const [rawAnnouncements, pendingAlerts, resolvedResult, rawTenants] = await Promise.all([
    fetchAll<any>("annonces", (from, to, count) =>
      supabase
        .from("announcements")
        .select("id, title, body, level, target_tenant_id, is_active, starts_at, ends_at, created_at, tenants(name)", count)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)),
    fetchAll<any>("alertes", (from, to, count) =>
      supabase.from("alerts").select(ALERT_COLUMNS, count).in("status", ["open", "acknowledged"]).order("created_at", { ascending: false }).order("id").range(from, to)),
    supabase
      .from("alerts")
      .select(ALERT_COLUMNS, { count: "exact" })
      .eq("status", "resolved")
      .order("created_at", { ascending: false })
      .limit(RESOLVED_SHOWN),
    fetchAll<any>("entreprises", (from, to, count) =>
      supabase.from("tenants").select("id, name", count).order("name", { ascending: true }).order("id").range(from, to)),
  ]);

  const announcements: AnnouncementItem[] = rawAnnouncements.map((a) => ({
    id: a.id,
    title: a.title,
    body: a.body,
    level: a.level,
    targetTenantId: a.target_tenant_id,
    targetTenantName: a.target_tenant_id ? a.tenants?.name || "Entreprise supprimée" : null,
    isActive: a.is_active,
    state: announcementState(a, now),
    startsAt: a.starts_at,
    endsAt: a.ends_at,
    createdAt: a.created_at,
  }));

  const toAlert = (alt: any): AlertItem => ({
    id: alt.id,
    ...alertText(alt, currentMeasure(alt, now)),
    severity: alt.severity,
    status: alt.status,
    tenantId: alt.tenant_id,
    tenantName: alt.tenants?.name || null,
    createdAt: alt.created_at,
    resolvedAt: alt.resolved_at,
  });
  const resolved = (unwrap<any[]>("alertes clôturées", resolvedResult) || []).map(toAlert);
  const pending = pendingAlerts.map(toAlert);
  // Une même alerte ne peut pas être dans les deux lectures : le statut les sépare (sauf changement entre les deux).
  const pendingIds = new Set(pending.map((a) => a.id));
  const alerts = [...pending, ...resolved.filter((a) => !pendingIds.has(a.id))];
  const open = pending.filter((a) => a.status === "open");

  return {
    summary: {
      activeAnnouncements: announcements.filter((a) => a.state === "live").length,
      openAlerts: open.length,
      criticalAlerts: open.filter((a) => a.severity === "critical").length,
      totalAlerts: pending.length + (resolvedResult.count ?? resolved.length),
    },
    announcements,
    alerts,
    tenants: rawTenants.map((t) => ({ id: t.id, name: t.name || "Entreprise sans nom" })),
  };
}

/**
 * Diffuse une nouvelle annonce aux postes. La date de fin incluse va jusqu'à 23 h 59 (heure de Libreville) : elle
 * était enregistrée à minuit UTC, et l'annonce disparaissait au début du dernier jour.
 */
export async function createAnnouncementAction(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  await requireSuperadmin();
  try {
    const supabase = await createClient();

    const title = String(formData.get("title") || "").trim();
    const body = String(formData.get("body") || "").trim();
    const level = String(formData.get("level") || "info");
    const targetTenantId = String(formData.get("targetTenantId") || "").trim() || null;
    const endDay = String(formData.get("endsAt") || "").trim();

    if (!title || title.length < 3) return { success: false, error: "Titre requis (3 car. min)." };
    if (!body || body.length < 5) return { success: false, error: "Contenu de l'annonce requis (5 car. min)." };
    if (!ANNOUNCEMENT_LEVELS[level]) return { success: false, error: "Niveau d'annonce inconnu." };
    if (endDay && !/^\d{4}-\d{2}-\d{2}$/.test(endDay)) return { success: false, error: "Date de fin invalide." };
    if (endDay && endDay < localDay()) return { success: false, error: "La date de fin est déjà passée : l'annonce ne s'afficherait jamais." };
    const endsAt = endDay ? dayEndIso(endDay) : null;

    const { data: inserted, error: insertErr } = await supabase
      .from("announcements")
      .insert({
        title,
        body,
        level,
        target_tenant_id: targetTenantId,
        is_active: true,
        ends_at: endsAt,
      })
      .select("id")
      .single();

    if (insertErr) {
      return { success: false, error: dbErrorMessage(insertErr) };
    }

    await logHubAudit({
      action: "ANNOUNCEMENT_CREATE",
      targetType: "system",
      targetId: inserted?.id,
      tenantId: targetTenantId,
      reason: `Annonce « ${title} » (${ANNOUNCEMENT_LEVELS[level].label.toLowerCase()})`,
      metadata: { title, level, targetTenantId, endsAt },
    });

    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (err) {
    return unexpectedFailure(err);
  }
}

/**
 * Suspend ou réactive une annonce.
 */
export async function toggleAnnouncementAction(
  id: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  await requireSuperadmin();
  try {
    const supabase = await createClient();

    const failure = updateError(
      await supabase.from("announcements").update({ is_active: isActive }).eq("id", id).select("id"),
      "Cette annonce n'existe plus. Actualisez la page.",
    );
    if (failure) return { success: false, error: failure };

    await logHubAudit({
      action: isActive ? "ANNOUNCEMENT_ACTIVATE" : "ANNOUNCEMENT_DEACTIVATE",
      targetType: "system",
      targetId: id,
      reason: isActive ? "Annonce de nouveau affichée sur les postes" : "Annonce retirée des postes",
    });

    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (err) {
    return unexpectedFailure(err);
  }
}

/**
 * Prend en charge ou clôture une alerte système.
 */
export async function resolveAlertAction(
  alertId: string,
  newStatus: "acknowledged" | "resolved"
): Promise<{ success: boolean; error?: string }> {
  await requireSuperadmin();
  try {
    const supabase = await createClient();

    const updatePayload: Record<string, any> = {
      status: newStatus,
    };
    if (newStatus === "resolved") {
      updatePayload.resolved_at = new Date().toISOString();
    }

    // Une alerte clôturée entre-temps par un autre administrateur n'est pas rouverte par « Prendre en charge ».
    const failure = updateError(
      await supabase.from("alerts").update(updatePayload).eq("id", alertId).neq("status", "resolved").select("id"),
      "Cette alerte est déjà clôturée. Actualisez la page.",
    );
    if (failure) return { success: false, error: failure };

    await logHubAudit({
      action: `ALERT_${newStatus.toUpperCase()}`,
      targetType: "system",
      targetId: alertId,
      reason: newStatus === "resolved" ? "Alerte clôturée à la main" : "Alerte prise en charge",
    });

    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (err) {
    return unexpectedFailure(err);
  }
}
