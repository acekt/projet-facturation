"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { authErrorMessage } from "@/lib/auth/auth-errors";
import { createClient } from "@/utils/supabase/server";

export interface LoginState {
  message: string | null;
}

/**
 * Audit 24/12 (H9) : l'échec renvoie le message sans recharger la page (l'adresse saisie n'est plus effacée),
 * et le succès mène directement à l'écran MFA attendu (l'adresse restait « / » sur l'écran de vérification).
 */
export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!email || !password) return { message: "Saisissez votre adresse e-mail et votre mot de passe." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { message: authErrorMessage(error) };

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
