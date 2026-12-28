"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Action demandée par l'adresse (`?new=1`, `?tab=alerts`) : elle est exécutée puis retirée de l'adresse. Sans cela,
 * recharger la page rouvrait la fenêtre, et la redemander depuis la recherche ne faisait rien.
 */
export function useUrlAction(name: string, onValue: (value: string) => void): void {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const value = params.get(name);
  const handler = useRef(onValue);
  useEffect(() => {
    handler.current = onValue;
  });
  useEffect(() => {
    if (!value) return;
    handler.current(value);
    const next = new URLSearchParams(params.toString());
    next.delete(name);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  }, [value, name, params, pathname, router]);
}
