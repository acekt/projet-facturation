"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { AlertOctagon, Home, Loader2, RotateCcw } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";

/**
 * Erreur inattendue. `retry` relit les données sur le serveur : l'ancien bouton appelait `reset`, qui réaffichait la même
 * erreur sans rien relire (Next.js, error.js).
 */
export function ErrorScreen({ error, retry, full = false }: { error: unknown; retry: () => void; full?: boolean }) {
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    console.error("[hub-error]", error);
  }, [error]);
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;

  return (
    <StateScreen
      full={full}
      role="alert"
      icon={AlertOctagon}
      tone="danger"
      title="Cette page n'a pas pu s'afficher"
      detail={
        digest ? (
          <p className="p-2.5 rounded-lg bg-muted/50 border border-border text-xs text-muted-foreground">
            Référence de l&apos;incident : <span className="font-mono font-semibold text-foreground select-all">{digest}</span>
          </p>
        ) : null
      }
      actions={
        <>
          <Button type="button" size="sm" disabled={pending} onClick={() => startTransition(() => retry())}>
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />}
            Réessayer
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link href="/admin">
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              Centre de contrôle
            </Link>
          </Button>
        </>
      }
    >
      La lecture des données a échoué ou la page a rencontré une erreur. Aucune donnée n&apos;a été modifiée. Vérifiez la
      connexion, puis réessayez.
    </StateScreen>
  );
}
