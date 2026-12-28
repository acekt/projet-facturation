import { createServerClient } from "@supabase/ssr";
import { fetchWithTimeout } from "@/utils/supabase/fetch";
import { cookies } from "next/headers";
import { connection } from "next/server";

export async function createClient() {
  // Le client lit l'heure dès sa création : pendant le préchargement d'un lien, Next.js le signalait comme une erreur
  // (« unstable value Date.now() ») des centaines de fois dans le journal. connection() réserve la suite aux vraies visites.
  await connection();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => {
              cookieStore.set(name, value, options);
            });
          } catch (error) {
            // The `set` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing
            // user sessions.
          }
        },
      },
    }
  );
}
