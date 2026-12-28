import { createServerClient } from "@supabase/ssr";
import { UNREADABLE_RIGHTS } from "@/lib/auth/refusal";
import { fetchWithTimeout } from "@/utils/supabase/fetch";
import { NextResponse, type NextRequest } from "next/server";

export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({
    request,
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      global: { fetch: fetchWithTimeout },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          supabaseResponse = NextResponse.next({
            request,
          });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Appel obligatoire à getUser() pour rafraîchir et initialiser la session
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  const isLoginRoute = pathname.startsWith("/login");
  // Pages publiques qui ne nécessitent aucun statut (callback Auth, pages d'erreur).
  const isStatusFreeRoute =
    pathname.startsWith("/auth") ||
    pathname === "/forbidden" ||
    pathname === "/unauthorized";

  // 1. Redirection si non authentifié et sur route protégée
  if (!user) {
    if (!isLoginRoute && !isStatusFreeRoute) {
      const url = request.nextUrl.clone();
      url.pathname = "/login";
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  // Les pages d'erreur restent accessibles sans interroger le statut : un compte
  // refusé n'est jamais renvoyé en boucle.
  if (isStatusFreeRoute) {
    return supabaseResponse;
  }

  // 2. Statut administrateur plateforme, évalué par la base (private.platform_admins,
  //    profil actif, compte Auth valide). Ni profiles.role, ni la claim user_role, ni une
  //    liste d'emails ne confèrent ce privilège. Toute erreur de la RPC ferme l'accès.
  const { data: rawStatus, error: statusError } = await supabase.rpc("platform_admin_status");
  const status = statusError ? null : (rawStatus as string | null);
  const isPlatformAdmin = status === "active" || status === "mfa_required";

  // /login : un administrateur plateforme déjà connecté repart vers l'accueil ;
  // un autre compte peut s'y reconnecter (changement de compte depuis /forbidden).
  if (isLoginRoute) {
    if (isPlatformAdmin) {
      const url = request.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return supabaseResponse;
  }

  if (!isPlatformAdmin) {
    const url = request.nextUrl.clone();
    url.pathname = "/forbidden";
    // Une panne n'est pas un refus : l'écran le dit, mais l'accès reste fermé.
    url.search = statusError ? `?${UNREADABLE_RIGHTS.name}=${UNREADABLE_RIGHTS.value}` : "";
    return NextResponse.redirect(url);
  }

  // 3. AAL2 obligatoire : seules les pages d'enrôlement / validation MFA restent accessibles
  if (!pathname.startsWith("/mfa")) {
    const { data: aalData } =
      await supabase.auth.mfa.getAuthenticatorAssuranceLevel();

    if (status === "mfa_required" || aalData?.currentLevel !== "aal2") {
      const url = request.nextUrl.clone();
      url.pathname = aalData?.nextLevel === "aal2" ? "/mfa/verify" : "/mfa/enroll";
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
