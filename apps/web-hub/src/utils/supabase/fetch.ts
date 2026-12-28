/** Au-delà, le service est considéré comme injoignable ; les lectures du Hub prennent d'ordinaire moins de 2 secondes. */
export const SUPABASE_TIMEOUT_MS = 15_000;

/**
 * Appels à Supabase avec un délai maximal (ADR-0106). Sans lui, une base qui accepte la connexion sans répondre laissait
 * le Hub sur une page blanche, sans fin : l'écran d'erreur et son bouton « Réessayer » n'apparaissaient jamais.
 */
export const fetchWithTimeout: typeof fetch = (input, init) => {
  const timeout = AbortSignal.timeout(SUPABASE_TIMEOUT_MS);
  return fetch(input, { ...init, signal: init?.signal ? AbortSignal.any([init.signal, timeout]) : timeout });
};
