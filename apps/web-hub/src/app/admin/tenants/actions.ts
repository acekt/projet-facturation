"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { requireSuperadmin } from "@/lib/auth/dal";
import { logHubAudit } from "@/lib/audit";
import { mapBreakGlassError } from "@/lib/breakGlass";
import { EXTENSION_DAYS, MIN_REASON, MIN_SUPPORT_REASON, TRIAL_DAYS, TRIAL_PLAN_CODE } from "@/lib/constants";
import { dbErrorMessage, updateError } from "@/lib/db-error";
import { formatDate } from "@/lib/format";
import { fetchAll } from "@/lib/kpi/fetch-all";
import { licenceState, type TenantStatus } from "@/lib/kpi/rules";
import { matchesSearch } from "@/lib/search";

export interface ActionResult<T = unknown> {
  success: boolean;
  data?: T;
  error?: string;
  /** Ce qui a réellement été fait, à afficher tel quel. */
  message?: string;
}

const DAY_MS = 86_400_000;
const NOT_WRITTEN = "Rien n'a été enregistré : l'entreprise n'existe plus ou vos droits ont changé. Actualisez la page.";

/**
 * Création d'une nouvelle entreprise cliente par le Super Admin.
 */
export async function createTenantAction(formData: FormData): Promise<ActionResult<{ id: string }>> {
  await requireSuperadmin();
  const supabase = await createClient();

  const name = (formData.get("name") as string)?.trim();
  // Audit 24/12 (H6) : pays par défaut Gabon (marché du produit), comme la base (migration 20261224120000).
  const country = (formData.get("country") as string)?.trim() || "Gabon";
  const planId = (formData.get("planId") as string)?.trim() || null;
  const notes = (formData.get("notes") as string)?.trim() || null;
  const licenceDays = Number(formData.get("licenceDays") || 0);

  if (!name || name.length < 2) {
    return { success: false, error: "La raison sociale de l'entreprise est obligatoire (2 caractères minimum)." };
  }

  if (licenceDays && !(EXTENSION_DAYS as readonly number[]).includes(licenceDays)) {
    return { success: false, error: "Durée de licence invalide." };
  }

  // La formule d'essai crée une entreprise À L'ESSAI, avec une fin : elle était créée « active » sans échéance, donc
  // gratuite pour toujours et comptée parmi les clientes (ADR-0106).
  let isTrial = false;
  if (planId) {
    const { data: plan, error: planErr } = await supabase.from("plans").select("code").eq("id", planId).single();
    if (planErr || !plan) return { success: false, error: "Formule introuvable." };
    isTrial = plan.code === TRIAL_PLAN_CODE;
  }
  const inDays = (days: number) => new Date(Date.now() + days * DAY_MS).toISOString();

  // 1. Insertion de l'entreprise
  const { data: tenantData, error: tenantErr } = await supabase
    .from("tenants")
    .insert({
      name,
      country,
      status: isTrial ? "trial" : "active",
      trial_ends_at: isTrial ? inDays(licenceDays || TRIAL_DAYS) : null,
      license_expires_at: !isTrial && licenceDays ? inDays(licenceDays) : null,
      plan_id: planId || undefined,
      notes,
    })
    .select("id")
    .single();

  if (tenantErr || !tenantData) {
    return { success: false, error: dbErrorMessage(tenantErr, "L'entreprise n'a pas été créée") };
  }

  // 2. Journalisation d'audit immuable
  await logHubAudit({
    action: "tenant.create",
    targetType: "tenant",
    targetId: tenantData.id,
    tenantId: tenantData.id,
    reason: "Création depuis le Hub",
    metadata: { name, country, planId, trial: isTrial, licenceDays: licenceDays || null },
  });

  revalidatePath("/admin", "layout");
  return { success: true, data: { id: tenantData.id } };
}

/**
 * Suspension ou réactivation d'une entreprise, appliquée par ses postes à la synchronisation suivante.
 *
 * La réactivation rend l'état d'AVANT la suspension (ADR-0106) : une entreprise à l'essai devenait « active » sans
 * échéance, donc cliente gratuite pour toujours ; une entreprise expirée retrouvait un accès complet.
 */
export async function toggleTenantStatusAction(params: {
  tenantId: string;
  status: "active" | "suspended";
  reason?: string;
}): Promise<ActionResult<{ status: TenantStatus }>> {
  await requireSuperadmin();
  const supabase = await createClient();
  const suspend = params.status === "suspended";
  const reason = params.reason?.trim() || null;

  if (suspend && (!reason || reason.length < MIN_REASON)) {
    return { success: false, error: `Un motif de suspension clair est obligatoire (${MIN_REASON} caractères min).` };
  }

  const { data: tenant, error: readErr } = await supabase
    .from("tenants")
    .select("status, license_expires_at, trial_ends_at")
    .eq("id", params.tenantId)
    .single();
  if (readErr || !tenant) return { success: false, error: "Entreprise introuvable." };
  const current = String(tenant.status || "active").toLowerCase() as TenantStatus;
  if (suspend === (current === "suspended")) {
    return { success: false, error: suspend ? "Cette entreprise est déjà suspendue." : "Cette entreprise n'est pas suspendue." };
  }

  let nextStatus: TenantStatus = "suspended";
  if (!suspend) {
    const { data: lastSuspension } = await supabase
      .from("hub_audit_logs")
      .select("metadata")
      .eq("tenant_id", params.tenantId)
      .eq("action", "tenant.suspend")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const previous = (lastSuspension?.metadata as { previousStatus?: string } | null)?.previousStatus;
    // Suspension antérieure à cette trace : un essai encore en cours, sans licence, est rendu à l'essai.
    const trialRunning = !tenant.license_expires_at && !!tenant.trial_ends_at && new Date(tenant.trial_ends_at).getTime() > Date.now();
    nextStatus = previous === "trial" || previous === "expired" || previous === "active" ? previous : trialRunning ? "trial" : "active";
    // Licence prolongée pendant la suspension : l'entreprise n'est plus expirée.
    if (nextStatus === "expired" && tenant.license_expires_at && new Date(tenant.license_expires_at).getTime() > Date.now()) nextStatus = "active";
  }

  const result = await supabase
    .from("tenants")
    .update({
      status: nextStatus,
      suspended_reason: suspend ? reason : null,
      suspended_at: suspend ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.tenantId)
    .select("id");
  const failure = updateError(result, NOT_WRITTEN);
  if (failure) return { success: false, error: failure };

  await logHubAudit({
    action: suspend ? "tenant.suspend" : "tenant.reactivate",
    targetType: "tenant",
    targetId: params.tenantId,
    tenantId: params.tenantId,
    reason: reason || (suspend ? null : "Levée de la suspension"),
    metadata: { previousStatus: current, newStatus: nextStatus },
  });

  revalidatePath("/admin", "layout");
  if (suspend) {
    return { success: true, data: { status: nextStatus }, message: "Ses postes passent en consultation seule à leur prochaine synchronisation." };
  }
  const { state, deadline } = licenceState({
    status: nextStatus,
    licenseExpiresAt: tenant.license_expires_at,
    trialEndsAt: tenant.trial_ends_at,
  });
  const message =
    state === "expired"
      ? "La suspension est levée, mais la licence est échue : prolongez-la pour rendre l'accès."
      : state === "grace"
        ? `La suspension est levée. La licence est échue depuis le ${formatDate(deadline)} : prolongez-la avant la fin de la période de grâce.`
        : state === "trial"
          ? `La période d'essai reprend, jusqu'au ${formatDate(deadline)}.`
          : "Ses postes retrouvent un accès complet à leur prochaine synchronisation.";
  return { success: true, data: { status: nextStatus }, message };
}

/**
 * Changement de formule d'une entreprise. Une entreprise à l'essai qui reçoit une formule payante devient cliente
 * (ADR-0106) : rien d'autre ne le faisait, elle restait « à l'essai » pour toujours. Son échéance est conservée.
 */
export async function updateTenantPlanAction(params: {
  tenantId: string;
  planId: string;
}): Promise<ActionResult> {
  await requireSuperadmin();
  const supabase = await createClient();

  const [{ data: tenant }, { data: plan }] = await Promise.all([
    supabase.from("tenants").select("status, plan_id, license_expires_at, trial_ends_at").eq("id", params.tenantId).single(),
    supabase.from("plans").select("code, name, price_xaf").eq("id", params.planId).single(),
  ]);
  if (!tenant) return { success: false, error: "Entreprise introuvable." };
  if (!plan) return { success: false, error: "Formule introuvable." };

  const becomesCustomer = tenant.status === "trial" && plan.code !== TRIAL_PLAN_CODE && Number(plan.price_xaf) > 0;
  const deadline = tenant.license_expires_at || tenant.trial_ends_at || null;

  const result = await supabase
    .from("tenants")
    .update({
      plan_id: params.planId,
      ...(becomesCustomer ? { status: "active", license_expires_at: deadline } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.tenantId)
    .select("id");
  const failure = updateError(result, NOT_WRITTEN);
  if (failure) return { success: false, error: failure };

  await logHubAudit({
    action: "tenant.update_plan",
    targetType: "tenant",
    targetId: params.tenantId,
    tenantId: params.tenantId,
    reason: `Formule « ${plan.name} »`,
    metadata: { previousPlanId: tenant.plan_id ?? null, newPlanId: params.planId, trialConverted: becomesCustomer },
  });

  revalidatePath("/admin", "layout");
  return {
    success: true,
    message: becomesCustomer
      ? `Formule « ${plan.name} » appliquée : l'entreprise n'est plus à l'essai.${deadline ? ` Échéance conservée au ${formatDate(deadline)} : prolongez la licence.` : ""}`
      : `Formule « ${plan.name} » appliquée.`,
  };
}

/**
 * Mise à jour des notes internes confidentielles du Super Admin.
 */
export async function updateTenantNotesAction(params: {
  tenantId: string;
  notes: string;
}): Promise<ActionResult> {
  await requireSuperadmin();
  const supabase = await createClient();

  const result = await supabase
    .from("tenants")
    .update({
      notes: params.notes.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.tenantId)
    .select("id");
  const failure = updateError(result, NOT_WRITTEN);
  if (failure) return { success: false, error: failure };

  // Le contenu des notes reste hors du journal ; seule la modification est tracée.
  await logHubAudit({
    action: "tenant.update_notes",
    targetType: "tenant",
    targetId: params.tenantId,
    tenantId: params.tenantId,
    reason: "Notes internes modifiées",
  });

  revalidatePath("/admin", "layout");
  return { success: true };
}

/**
 * Bris de glace (D9, ADR-0105) : ouvre un accès support en LECTURE SEULE aux factures, devis et clients de
 * l'entreprise, pour une durée limitée. L'accès est gardé en base (hub_break_glass_grants) : le bandeau
 * survit au rechargement, la lecture des documents l'exige, et chaque consultation est tracée par la base.
 */
export async function breakGlassAccessAction(params: {
  tenantId: string;
  reason: string;
  minutes?: number;
}): Promise<ActionResult<{ authorizedUntil: string; grantId: string }>> {
  await requireSuperadmin();

  const reason = params.reason?.trim();
  if (!reason || reason.length < MIN_SUPPORT_REASON) {
    return {
      success: false,
      error: `Indiquez un motif précis (${MIN_SUPPORT_REASON} caractères min) : ticket, demande du client ou incident.`,
    };
  }
  const minutes = params.minutes ?? 60;
  if (!Number.isInteger(minutes) || minutes < 15 || minutes > 240) {
    return { success: false, error: "Durée d'accès invalide (entre 15 et 240 minutes)." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_grant_break_glass", {
    p_tenant_id: params.tenantId,
    p_reason: reason,
    p_minutes: minutes,
  });

  if (error || !data) {
    return { success: false, error: mapBreakGlassError(error).error };
  }

  const grant = data as { id: string; expires_at: string };
  revalidatePath("/admin", "layout");
  return { success: true, data: { authorizedUntil: grant.expires_at, grantId: grant.id } };
}

/** Ferme un accès bris de glace avant son échéance (tracé par la base). */
export async function revokeBreakGlassAction(params: { tenantId: string; grantId: string }): Promise<ActionResult> {
  await requireSuperadmin();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_revoke_break_glass", { p_grant_id: params.grantId });
  if (error) return { success: false, error: mapBreakGlassError(error).error };
  revalidatePath("/admin", "layout");
  if (data === false) return { success: false, error: "Cet accès est déjà clos ou expiré." };
  return { success: true };
}

/**
 * Libère un poste de l'entreprise (ADR-0105, quotas de la formule) : la place est rendue et ce poste devra
 * de nouveau réserver une place à sa prochaine synchronisation (refusée si le quota est atteint entre-temps).
 * Suppression faite par la RPC `hub_release_device`, réservée au super-administrateur côté base.
 */
export async function releaseDeviceAction(params: {
  tenantId: string;
  deviceId: string;
  reason: string;
}): Promise<ActionResult> {
  await requireSuperadmin();

  const reason = params.reason?.trim() ?? "";
  if (!params.deviceId) return { success: false, error: "Poste inconnu." };
  if (reason.length < MIN_REASON) {
    return { success: false, error: "Indiquez un motif (au moins 5 caractères), par exemple « poste remplacé »." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_release_device", {
    p_tenant_id: params.tenantId,
    p_device_id: params.deviceId,
  });

  if (error) {
    if (error.code === "PGRST202" || error.code === "42883") {
      return { success: false, error: "La libération de poste n'est pas encore installée sur la base (migration 20261228120000 à appliquer)." };
    }
    return { success: false, error: dbErrorMessage(error, "Le poste n'a pas été libéré") };
  }
  if (data === false) {
    return { success: false, error: "Ce poste n'est plus enregistré pour cette entreprise." };
  }

  await logHubAudit({
    action: "tenant.release_device",
    targetType: "tenant",
    targetId: params.tenantId,
    tenantId: params.tenantId,
    reason,
    metadata: { deviceId: params.deviceId },
  });

  revalidatePath("/admin", "layout");
  return { success: true };
}

export interface TenantSearchHit {
  id: string;
  name: string;
  country: string | null;
}

/** Recherche d'une entreprise par son nom, pour la palette de commandes. */
export async function searchTenantsAction(query: string): Promise<ActionResult<TenantSearchHit[]>> {
  await requireSuperadmin();
  const q = String(query || "").trim().slice(0, 80);
  if (q.length < 2) return { success: true, data: [] };
  const supabase = await createClient();
  try {
    // Comparés ici et non par la base : « electricite » doit trouver « Électricité », comme dans toutes les listes du Hub.
    const tenants = await fetchAll<TenantSearchHit>("entreprises", (from, to, count) =>
      supabase.from("tenants").select("id, name, country", count).order("name", { ascending: true }).order("id").range(from, to));
    return { success: true, data: tenants.filter((t) => matchesSearch([t.name], q)).slice(0, 8).map(({ id, name, country }) => ({ id, name, country })) };
  } catch (err) {
    unstable_rethrow(err);
    return { success: false, error: "La recherche a échoué." };
  }
}
