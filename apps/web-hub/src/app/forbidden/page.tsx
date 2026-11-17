import { forbidden } from "next/navigation";
import { connection } from "next/server";

export const instant = false;

/**
 * Route de destination du middleware pour un compte authentifié qui n'est pas
 * administrateur plateforme (ou dont le statut n'a pas pu être vérifié).
 * Rend `app/forbidden.tsx` avec un statut HTTP 403 (experimental.authInterrupts).
 */
export default async function ForbiddenRoute() {
  await connection();
  forbidden();
}
