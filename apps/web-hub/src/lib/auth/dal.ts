import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import { forbidden, redirect } from "next/navigation";

export interface SuperadminSession {
  user: {
    id: string;
    email?: string;
  };
  profile: {
    id: string;
    role: string;
    fullName?: string | null;
    email?: string | null;
    isActive: boolean;
    tenantId?: string | null;
  };
  aal: {
    currentLevel: string | null;
    nextLevel: string | null;
    currentAuthenticationMethods: unknown[];
  } | null;
}

/** Statut renvoyé par la RPC `public.platform_admin_status()` (migration 20261117120000). */
export type PlatformAdminStatus = "none" | "mfa_required" | "active";

/**
 * Data Access Layer (DAL) : Exige formellement une session Super Admin valide.
 * Mémoïsé par requête via React.cache() pour éliminer les requêtes d'authentification dupliquées.
 *
 * Source de vérité : `private.platform_admins`, lue côté base par `platform_admin_status()`.
 * Ni `profiles.role`, ni la claim `user_role`, ni une liste d'emails ne confèrent ce privilège.
 *
 * - Utilisateur non connecté -> redirection /login.
 * - Pas administrateur plateforme (ou statut illisible) -> forbidden() (403 HTTP).
 * - Administrateur plateforme sans AAL2 -> /mfa/verify si un facteur est enrôlé, sinon /mfa/enroll.
 *   L'AAL2 est OBLIGATOIRE : il n'existe plus de chemin d'accès en AAL1.
 * - Profil désactivé -> forbidden().
 */
export const requireSuperadmin = cache(async (): Promise<SuperadminSession> => {
  const supabase = await createClient();

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    redirect("/login");
  }

  // 1. Statut administrateur plateforme, évalué par la base (JWT de l'utilisateur)
  const { data: rawStatus, error: statusError } = await supabase.rpc("platform_admin_status");
  const status = rawStatus as PlatformAdminStatus | null;

  if (statusError || (status !== "active" && status !== "mfa_required")) {
    forbidden();
  }

  // 2. AAL2 obligatoire
  const { data: aalData } =
    await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

  if (status === "mfa_required" || aalData?.currentLevel !== "aal2") {
    redirect(aalData?.nextLevel === "aal2" ? "/mfa/verify" : "/mfa/enroll");
  }

  // 3. Profil (affichage et état du compte uniquement : il ne confère aucun privilège)
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("id, role, full_name, email, is_active, tenant_id")
    .eq("id", user.id)
    .single();

  if (profileError || !profile || profile.is_active === false) {
    forbidden();
  }

  return {
    user: {
      id: user.id,
      email: user.email,
    },
    profile: {
      id: profile.id,
      role: "superadmin",
      fullName: profile.full_name,
      email: profile.email,
      isActive: profile.is_active,
      tenantId: profile.tenant_id,
    },
    aal: aalData,
  };
});

/**
 * Vérification non-bloquante du statut Super Admin (pour affichage conditionnel).
 */
export async function getCurrentSuperadmin(): Promise<SuperadminSession | null> {
  try {
    return await requireSuperadmin();
  } catch {
    return null;
  }
}
