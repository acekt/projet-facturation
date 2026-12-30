"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { Loader2, Radar, RotateCcw } from "lucide-react";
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
      illustration="outils"
      title="Cette page n'a pas pu s'afficher"
      detail={
        digest ? (
          <p className="mt-4 rounded-xl bg-surface-sunken px-4 py-3 text-sm text-muted-foreground">
            Référence de l&apos;incident <span className="font-code font-semibold text-foreground select-all">{digest}</span>
          </p>
        ) : null
      }
      actions={
        <>
          <Button type="button" disabled={pending} onClick={() => startTransition(() => retry())}>
            {pending ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RotateCcw aria-hidden="true" />}
            Réessayer
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin">
              <Radar aria-hidden="true" />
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
