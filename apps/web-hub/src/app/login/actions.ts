"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";

function translateAuthError(errorMessage?: string): string {
  if (!errorMessage) return "Une erreur est survenue lors de l'authentification.";
  const lower = errorMessage.toLowerCase();
  if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
    return "Identifiants invalides : adresse email ou mot de passe incorrect.";
  }
  if (lower.includes("email not confirmed")) {
    return "Adresse email non confirmée. Veuillez vérifier votre boîte de réception.";
  }
  if (lower.includes("too many requests") || lower.includes("rate limit")) {
    return "Trop de tentatives de connexion. Veuillez patienter quelques minutes avant de réessayer.";
  }
  if (lower.includes("user not found")) {
    return "Aucun compte Superadmin n'est associé à cette adresse.";
  }
  return errorMessage;
}

export interface LoginState {
  message: string | null;
}

/**
 * Audit 24/12 (H9) : l'échec renvoie le message sans recharger la page (l'adresse saisie n'est plus effacée),
 * et le succès mène directement à l'écran MFA attendu (l'adresse restait « / » sur l'écran de vérification).
 */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const supabase = await createClient();

  const email = (formData.get("email") as string || "").trim();
  const password = (formData.get("password") as string || "");

  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { message: translateAuthError(error.message) };
  }

  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  revalidatePath("/", "layout");
  if (aal?.currentLevel !== "aal2") {
    redirect(aal?.nextLevel === "aal2" ? "/mfa/verify" : "/mfa/enroll");
  }
  redirect("/");
}

export async function logout() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}
