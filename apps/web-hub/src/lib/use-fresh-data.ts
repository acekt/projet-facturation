"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export const REFRESH_EVERY_MS = 5 * 60_000;
const CHECK_EVERY_MS = 30_000;

/**
 * Garde les chiffres à jour quand le Hub reste ouvert (ADR-0109) : la page est relue toutes les cinq minutes tant que
 * l'onglet est visible, et au retour sur l'onglet. Le menu et la cloche vivent dans la coque, que Next.js ne relit pas
 * d'une page à l'autre : sans cela, leur compte d'alertes datait de l'ouverture du Hub.
 */
export function useFreshData(): void {
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    let checking = false;
    const refresh = async () => {
      if (checking || document.visibilityState !== "visible" || Date.now() - last < REFRESH_EVERY_MS) return;
      // Une fenêtre ouverte contient peut-être une saisie : la relecture attend sa fermeture.
      if (document.querySelector("[role=dialog],[role=alertdialog]")) return;
      checking = true;
      // Si le Hub ne répond pas, Next.js recharge la page entière et le navigateur affiche son écran d'erreur : on
      // s'assure donc qu'il répond avant de demander une relecture.
      const reachable = await fetch("/icon.png", { method: "HEAD", cache: "no-store" }).then((r) => r.ok, () => false);
      checking = false;
      if (!reachable) return;
      last = Date.now();
      router.refresh();
    };
    const check = () => void refresh();
    const timer = setInterval(check, CHECK_EVERY_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, [router]);
}
