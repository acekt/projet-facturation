import { unstable_rethrow } from "next/navigation";

type DbError = { code?: string; message?: string } | null | undefined;

/**
 * Message lisible d'une erreur de la base (ADR-0106). Le texte de PostgreSQL ou de PostgREST, en anglais et technique,
 * s'affichait tel quel ; il va dans le journal du serveur.
 */
export function dbErrorMessage(error: DbError, what = "L'enregistrement a échoué"): string {
  if (error) console.error("[hub-db]", error.code ?? "", error.message ?? error);
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if (code === "42501" || code === "PGRST301" || /row-level security|JWT/i.test(message)) {
    return `${what} : droits insuffisants ou session expirée. Reconnectez-vous au Hub.`;
  }
  if (code === "23505") return `${what} : cette valeur existe déjà.`;
  if (code === "23514" || code === "22P02" || code === "23502") return `${what} : une valeur n'est pas acceptée par la base.`;
  if (/fetch failed|network|timeout|ECONN/i.test(message)) return `${what} : la base ne répond pas. Réessayez dans un instant.`;
  // Message écrit par nos propres fonctions SQL (raise exception), déjà en français.
  if (code === "P0001" && message) {
    const own = message.replace(/^[A-Z_]+:\s*/, "");
    return own.charAt(0).toUpperCase() + own.slice(1);
  }
  return `${what}${code ? ` (code ${code})` : ""}. Réessayez dans un instant.`;
}

/**
 * Une modification refusée par les règles d'accès, ou visant une ligne supprimée, ne renvoie pas d'erreur : elle ne
 * modifie rien. L'écran annonçait un succès ; il faut demander la ligne modifiée (`.select("id")`) et la vérifier.
 */
export function updateError(result: { data?: unknown; error?: DbError }, missing: string): string | null {
  if (result.error) return dbErrorMessage(result.error);
  return Array.isArray(result.data) && result.data.length > 0 ? null : missing;
}

/** Fin d'un `catch` d'action serveur : les redirections de Next.js passent, le reste devient un message. */
export function unexpectedFailure(err: unknown): { success: false; error: string } {
  unstable_rethrow(err);
  return { success: false, error: dbErrorMessage(err instanceof Error ? { message: err.message } : null, "L'opération a échoué") };
}
