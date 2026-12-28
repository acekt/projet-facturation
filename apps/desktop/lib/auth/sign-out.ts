"use client"

import { logoutUser } from "@/app/actions/auth.actions"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { allowPageUnload } from "@/lib/navigation-guard"

/**
 * Fermeture de session commune au menu latéral, à la barre du haut, au changement de mot de passe obligatoire et au
 * délai d'inactivité (ADR-0106). Cloud (borné à 2 s) et session locale sont fermés en parallèle.
 *
 * Retourne `false` si la session locale n'a pas pu être fermée : rediriger ramènerait aussitôt dans l'application.
 */
export async function signOut(reason?: "idle"): Promise<boolean> {
  const [cloud, local] = await Promise.allSettled([
    supabaseSession.logout(),
    reason ? logoutUser(reason) : logoutUser(),
  ])
  if (cloud.status === "rejected") console.warn("Fermeture de la session Cloud impossible :", cloud.reason)
  if (local.status === "rejected") console.warn("Fermeture de la session locale impossible :", local.reason)
  if (local.status === "rejected" && !reason) return false

  // La sortie est décidée : la garde des formulaires ne doit plus retenir la page.
  allowPageUnload()
  window.location.href = reason ? `/login?reason=${reason}` : "/login"
  return true
}
