"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { dbErrorMessage, unexpectedFailure, updateError } from "@/lib/db-error";
import { requireSuperadmin } from "@/lib/auth/dal";
import { logHubAudit } from "@/lib/audit";
import { formatDate } from "@/lib/format";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";
import { isOperational, licenceState, monthlyPrice, tenantMonthlyRevenue, type TenantState } from "@/lib/kpi/rules";

export interface PlanDetail {
  id: string;
  code: string;
  name: string;
  description: string | null;
  priceXaf: number;
  billingPeriod: string;
  maxUsers: number | null;
  maxDevices: number | null;
  features: Record<string, any>;
  isActive: boolean;
  /** Entreprises en service sur cette formule (clientes, à l'essai ou en période de grâce). */
  subscribersCount: number;
  /** Revenu mensuel des seules entreprises clientes : un essai ne rapporte rien, l'annuel compte pour un douzième. */
  monthlyRevenueXaf: number;
}

export interface ExpiringTenantLicense {
  tenantId: string;
  tenantName: string;
  planName: string;
  state: TenantState;
  licenseExpiresAt: string | null;
  daysRemaining: number;
}

export interface PlansAndLicencesData {
  summary: {
    totalPlans: number;
    activeSubscribers: number;
    expiringCount: number;
    mrrTotalXaf: number;
  };
  plans: PlanDetail[];
  expiringLicenses: ExpiringTenantLicense[];
}

/**
 * Récupère le catalogue des plans d'abonnement et la veille des licences expirantes.
 */
export async function getPlansAndLicences(): Promise<PlansAndLicencesData> {
  await requireSuperadmin();
  const supabase = createAdminClient();

  const now = Date.now();
  const [plansResult, tenants] = await Promise.all([
    supabase.from("plans").select("*").order("price_xaf", { ascending: true }),
    fetchAll<any>("entreprises", (from, to, count) =>
      supabase
        .from("tenants")
        .select("id, name, status, plan_id, license_expires_at, trial_ends_at, plans(id, name, price_xaf, billing_period)", count)
        .order("id")
        .range(from, to)),
  ]);
  const rawPlans = unwrap<any[]>("formules", plansResult) || [];

  const byPlan = new Map<string, { subscribers: number; revenue: number }>();
  const expiringLicenses: ExpiringTenantLicense[] = [];
  let mrrTotalXaf = 0;
  let activeSubscribers = 0;

  for (const t of tenants) {
    const licence = licenceState({ status: t.status, licenseExpiresAt: t.license_expires_at, trialEndsAt: t.trial_ends_at }, now);
    const revenue = tenantMonthlyRevenue(t.status, licence.state, t.plans);
    mrrTotalXaf += revenue;
    if (isOperational(licence.state)) {
      activeSubscribers++;
      if (t.plan_id) {
        const cur = byPlan.get(t.plan_id) || { subscribers: 0, revenue: 0 };
        byPlan.set(t.plan_id, { subscribers: cur.subscribers + 1, revenue: cur.revenue + revenue });
      }
    }
    // À surveiller : échéance dans 30 jours ou déjà passée.
    if (licence.daysLeft !== null && licence.daysLeft <= 30) {
      expiringLicenses.push({
        tenantId: t.id,
        tenantName: t.name || "Entreprise sans nom",
        planName: t.plans?.name || "Sans formule",
        state: licence.state,
        licenseExpiresAt: licence.deadline,
        daysRemaining: licence.daysLeft,
      });
    }
  }

  const plans: PlanDetail[] = rawPlans.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    priceXaf: Number(p.price_xaf) || 0,
    billingPeriod: p.billing_period || "monthly",
    maxUsers: p.max_users ?? null,
    maxDevices: p.max_devices ?? null,
    features: p.features || {},
    isActive: p.is_active ?? true,
    subscribersCount: byPlan.get(p.id)?.subscribers || 0,
    monthlyRevenueXaf: Math.round(byPlan.get(p.id)?.revenue || 0),
  }));
  // Ordre de prix comparable : une formule annuelle est classée à son équivalent mensuel.
  plans.sort((a, b) => monthlyPrice(a.priceXaf, a.billingPeriod) - monthlyPrice(b.priceXaf, b.billingPeriod));
  expiringLicenses.sort((a, b) => a.daysRemaining - b.daysRemaining);

  return {
    summary: {
      totalPlans: plans.filter((p) => p.isActive).length,
      activeSubscribers,
      expiringCount: expiringLicenses.length,
      mrrTotalXaf: Math.round(mrrTotalXaf),
    },
    plans,
    expiringLicenses,
  };
}

/**
 * Prolonge la licence d'une entreprise et journalise l'audit. Renvoie la nouvelle échéance et l'état obtenu, pour que
 * l'écran annonce ce qui s'est vraiment passé (une entreprise suspendue le reste).
 */
export async function extendLicenseAction(
  tenantId: string,
  daysToAdd: number,
  reason: string
): Promise<{ success: boolean; error?: string; message?: string }> {
  await requireSuperadmin();
  try {
    const supabase = await createClient();

    if (!tenantId) return { success: false, error: "Entreprise non précisée." };
    if (!Number.isInteger(daysToAdd) || daysToAdd <= 0 || daysToAdd > 3650) {
      return { success: false, error: "Nombre de jours invalide (entier de 1 à 3650)." };
    }
    if (!reason || reason.trim().length < 5) {
      return { success: false, error: "Le motif doit comporter au moins 5 caractères." };
    }

    const { data: tenant, error: fetchErr } = await supabase
      .from("tenants")
      .select("id, name, license_expires_at, trial_ends_at, status")
      .eq("id", tenantId)
      .single();

    if (fetchErr || !tenant) {
      return { success: false, error: "Entreprise introuvable." };
    }

    // La base est l'échéance réelle : pour un essai, sa date de fin (sinon les jours d'essai restants étaient perdus).
    const { deadline } = licenceState({
      status: tenant.status,
      licenseExpiresAt: tenant.license_expires_at,
      trialEndsAt: tenant.trial_ends_at,
    });
    const baseMs = Math.max(Date.now(), deadline ? new Date(deadline).getTime() || 0 : 0);
    const newExpiryDate = new Date(baseMs + daysToAdd * 24 * 3600 * 1000).toISOString();

    const updatePayload: Record<string, any> = {
      license_expires_at: newExpiryDate,
    };
    // Décision du 28/12 (ADR-0105) : la prolongation remet en service une entreprise EXPIRÉE seulement.
    // Une suspension décidée par un super-administrateur reste en place jusqu'à une réactivation explicite.
    const reactivated = tenant.status === "expired";
    if (reactivated) {
      updatePayload.status = "active";
    }

    const failure = updateError(
      await supabase.from("tenants").update(updatePayload).eq("id", tenantId).select("id"),
      "La licence n'a pas été prolongée : droits insuffisants. Reconnectez-vous au Hub.",
    );
    if (failure) return { success: false, error: failure };

    await logHubAudit({
      action: "LICENSE_EXTEND",
      targetType: "tenant",
      targetId: tenantId,
      tenantId,
      reason,
      metadata: {
        daysAdded: daysToAdd,
        previousExpiry: deadline,
        newExpiry: newExpiryDate,
        previousStatus: tenant.status,
        reactivated,
      },
    });

    revalidatePath("/admin", "layout");
    const end = `Nouvelle échéance : ${formatDate(newExpiryDate)}.`;
    return {
      success: true,
      message:
        tenant.status === "suspended"
          ? `${end} L'entreprise reste suspendue jusqu'à sa réactivation.`
          : reactivated
            ? `${end} L'entreprise est remise en service.`
            : end,
    };
  } catch (err) {
    return unexpectedFailure(err);
  }
}

/** Entier strictement positif saisi dans un formulaire, sinon null. */
const positiveInteger = (value: FormDataEntryValue | null): number | null => {
  const text = String(value ?? "").replace(/\s/g, "");
  return /^\d+$/.test(text) && Number(text) > 0 ? Number(text) : null;
};

/**
 * Crée une nouvelle formule d'abonnement.
 */
export async function createPlanAction(
  formData: FormData
): Promise<{ success: boolean; error?: string }> {
  await requireSuperadmin();
  try {
    const supabase = await createClient();

    const code = String(formData.get("code") || "").trim().toLowerCase();
    const name = String(formData.get("name") || "").trim();
    const description = String(formData.get("description") || "").trim();
    const priceText = String(formData.get("priceXaf") ?? "").replace(/\s/g, "") || "0";
    // Champs absents : quotas par défaut. Champs saisis : une valeur nulle ou négative est refusée, plus remplacée en silence.
    const maxUsers = formData.has("maxUsers") ? positiveInteger(formData.get("maxUsers")) : 5;
    const maxDevices = formData.has("maxDevices") ? positiveInteger(formData.get("maxDevices")) : 3;
    const billingPeriod = String(formData.get("billingPeriod") || "monthly");

    if (!code || code.length < 3) return { success: false, error: "Code de formule invalide (3 caractères minimum)." };
    if (!/^[a-z0-9_-]+$/.test(code)) return { success: false, error: "Code de formule invalide : lettres sans accent, chiffres, « - » et « _ » seulement." };
    if (!name || name.length < 3) return { success: false, error: "Nom de la formule requis (3 caractères minimum)." };
    if (!/^\d+$/.test(priceText)) return { success: false, error: "Prix invalide : un nombre entier de FCFA, positif ou nul." };
    const priceXaf = Number(priceText);
    if (maxUsers === null) return { success: false, error: "Nombre d'utilisateurs invalide (1 au minimum)." };
    if (maxDevices === null) return { success: false, error: "Nombre de postes invalide (1 au minimum)." };
    if (!["monthly", "annual", "lifetime"].includes(billingPeriod)) return { success: false, error: "Périodicité invalide." };

    const { error: insertErr } = await supabase.from("plans").insert({
      code,
      name,
      description: description || null,
      price_xaf: priceXaf,
      billing_period: billingPeriod,
      max_users: maxUsers,
      max_devices: maxDevices,
      features: { sync: true, multi_device: true, export_csv: true },
      is_active: true,
    });

    if (insertErr) {
      return { success: false, error: insertErr.code === "23505" ? `Le code « ${code} » est déjà utilisé par une autre formule.` : dbErrorMessage(insertErr) };
    }

    await logHubAudit({
      action: "PLAN_CREATE",
      targetType: "system",
      targetId: code,
      reason: `Création de la formule « ${name} »`,
      metadata: { code, name, priceXaf, billingPeriod, maxUsers, maxDevices },
    });

    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (err) {
    return unexpectedFailure(err);
  }
}
