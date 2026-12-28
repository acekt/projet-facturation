type AuthFailure = { code?: string; status?: number; name?: string; message?: string } | null | undefined;

/** Le service n'a pas répondu, ou a refusé pour excès de demandes : la saisie n'est pas en cause. */
export function isServiceFailure(error: AuthFailure): boolean {
  if (!error) return false;
  return (
    error.name === "AuthRetryableFetchError" ||
    error.status === 0 ||
    error.status === 429 ||
    (error.status ?? 0) >= 500 ||
    /rate_limit|timeout/.test(error.code ?? "") ||
    /fetch failed|failed to fetch|network/i.test(error.message ?? "")
  );
}

/**
 * Messages de connexion et de double facteur (ADR-0106), d'après le code d'erreur de Supabase Auth. Un code inconnu donne
 * un message générique : le texte anglais du service s'affichait tel quel.
 */
export function authErrorMessage(error: AuthFailure): string {
  const code = error?.code ?? "";
  const message = (error?.message ?? "").toLowerCase();
  if (code.includes("rate_limit") || error?.status === 429 || message.includes("rate limit")) {
    return "Trop de tentatives. Patientez quelques minutes avant de réessayer.";
  }
  if (isServiceFailure(error)) return "Le service de connexion ne répond pas. Vérifiez la connexion, puis réessayez.";
  // Même message pour une adresse inconnue et un mauvais mot de passe : ne pas révéler les comptes existants.
  if (["invalid_credentials", "user_not_found", "validation_failed"].includes(code) || message.includes("invalid login credentials")) {
    return "Adresse e-mail ou mot de passe incorrect.";
  }
  if (code === "email_not_confirmed" || message.includes("email not confirmed")) {
    return "Cette adresse e-mail n'est pas confirmée. Ouvrez le message de confirmation reçu, puis réessayez.";
  }
  if (code === "user_banned") return "Ce compte est suspendu.";
  if (code === "mfa_verification_failed" || code === "mfa_verification_rejected") return "Code incorrect.";
  if (code === "mfa_challenge_expired") return "Ce code a expiré. Saisissez le code affiché maintenant.";
  if (code === "mfa_factor_not_found") return "Ce double facteur n'existe plus. Déconnectez-vous, puis reconnectez-vous.";
  if (code.includes("mfa_totp")) return "Le double facteur par application est désactivé sur le serveur d'authentification.";
  if (["session_not_found", "session_expired", "bad_jwt", "no_authorization"].includes(code) || error?.name === "AuthSessionMissingError") {
    return "Votre session a expiré. Déconnectez-vous, puis reconnectez-vous.";
  }
  return "La connexion a échoué. Réessayez dans un instant.";
}
