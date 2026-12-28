import type { Metadata } from "next";
import { Suspense } from "react";
import { ForbiddenScreen, RefusedScreen } from "@/components/auth/forbidden-screen";

export const metadata: Metadata = { title: "Accès impossible" };

/**
 * Accès fermé (403) : compte connecté qui n'est pas administrateur de la plateforme, compte désactivé, ou droits
 * impossibles à vérifier. Les deux boutons menaient à la même page, sans fermer la session du compte refusé.
 */
export default function ForbiddenPage() {
  return (
    <Suspense fallback={<RefusedScreen />}>
      <ForbiddenScreen />
    </Suspense>
  );
}
