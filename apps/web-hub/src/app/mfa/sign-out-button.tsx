"use client";

import { useFormStatus } from "react-dom";
import { logout } from "@/app/login/actions";

function Label({ children }: { children: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="min-h-9 cursor-pointer rounded-md px-2 text-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-3 focus-visible:outline-ring"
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
