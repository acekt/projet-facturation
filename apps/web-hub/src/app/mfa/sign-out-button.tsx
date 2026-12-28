"use client";

import { useFormStatus } from "react-dom";
import { logout } from "@/app/login/actions";

function Label({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline cursor-pointer rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {pending ? "Déconnexion…" : children}
    </button>
  );
}

/**
 * Revient à la connexion en fermant la session. « Annuler et revenir à la connexion » ne la fermait pas : le compte
 * étant déjà connecté, /login renvoyait aussitôt au double facteur, sans fin.
 */
export function SignOutButton({ children }: { children: string }) {
  return (
    <form action={logout}>
      <Label>{children}</Label>
    </form>
  );
}
