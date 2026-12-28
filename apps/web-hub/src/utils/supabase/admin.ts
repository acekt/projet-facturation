import { createClient } from "@supabase/supabase-js";
import { fetchWithTimeout } from "@/utils/supabase/fetch";

/**
 * Client Supabase avec droits Service Role (accès direct haute performance sans surcharge RLS).
 * Réservé exclusivement aux requêtes analytiques et d'agrégation du Hub Super Admin
 * protégées en amont par requireSuperadmin().
 *
 * Aucune valeur de repli : l'absence de configuration est une erreur (pas d'URL de
 * projet codée en dur, pas de bascule silencieuse vers la clé anon).
 */
export function createAdminClient() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "[Hub] Configuration manquante : NEXT_PUBLIC_SUPABASE_URL et SUPABASE_SERVICE_ROLE_KEY sont requis pour le client d'administration."
    );
  }

  return createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
    global: { fetch: fetchWithTimeout },
  });
}
