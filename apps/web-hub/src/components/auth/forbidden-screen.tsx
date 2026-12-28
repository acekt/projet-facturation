"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CloudOff, LogOut, RotateCcw, ShieldAlert } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { StateScreen } from "@/components/admin/state-screen";
import { logout } from "@/app/login/actions";
import { UNREADABLE_RIGHTS } from "@/lib/auth/refusal";

function SwitchAccount({ primary }: { primary: boolean }) {
  return (
    <form action={logout}>
      <Button type="submit" size="sm" variant={primary ? "default" : "outline"} className="w-full">
        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        Changer de compte
      </Button>
    </form>
  );
}

function CheckAgain({ primary }: { primary: boolean }) {
  return (
    <Button asChild size="sm" variant={primary ? "default" : "outline"}>
      <Link href="/" prefetch={false}>
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Vérifier à nouveau
      </Link>
    </Button>
  );
}

export function RefusedScreen() {
  return (
    <StateScreen
      full
      icon={ShieldAlert}
      tone="danger"
      title="Accès refusé"
      actions={
        <>
          <SwitchAccount primary />
          <CheckAgain primary={false} />
        </>
      }
    >
      Le Hub est réservé aux super-administrateurs de la plateforme. Ce compte n&apos;a pas ce droit, il est désactivé, ou ses
      droits n&apos;ont pas pu être vérifiés.
    </StateScreen>
  );
}

/**
 * Accès fermé (403). Pendant une panne de la base, les droits sont illisibles et le Hub reste fermé : l'écran annonçait
 * « Accès refusé » à un super-administrateur en règle et lui proposait d'abord de changer de compte (ADR-0106).
 */
export function ForbiddenScreen() {
  if (useSearchParams().get(UNREADABLE_RIGHTS.name) !== UNREADABLE_RIGHTS.value) return <RefusedScreen />;
  return (
    <StateScreen
      full
      icon={CloudOff}
      tone="warning"
      title="Vérification impossible"
      actions={
        <>
          <CheckAgain primary />
          <SwitchAccount primary={false} />
        </>
      }
    >
      Le serveur n&apos;a pas répondu : vos droits d&apos;accès n&apos;ont pas pu être vérifiés, le Hub reste donc fermé. Vérifiez
      la connexion, puis réessayez.
    </StateScreen>
  );
}
