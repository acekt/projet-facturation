"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

/** Fil d'avancement en haut de l'écran : il part dès le clic sur un lien, avant la réponse du serveur. */
export function NavigationProgressBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isNavigating, setIsNavigating] = useState(false);

  // La nouvelle page est là.
  useEffect(() => {
    setIsNavigating(false);
  }, [pathname, searchParams]);

  // Aucune navigation n'a abouti : le fil ne reste pas affiché.
  useEffect(() => {
    if (!isNavigating) return;
    const safetyTimer = setTimeout(() => setIsNavigating(false), 3500);
    return () => clearTimeout(safetyTimer);
  }, [isNavigating]);

  useEffect(() => {
    const handleLinkClick = (e: MouseEvent) => {
      // Clic molette, clic droit ou touche modificatrice : le lien s'ouvre ailleurs.
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement).closest("a");
      const href = anchor?.getAttribute("href");
      if (!anchor || !href || /^(#|mailto:|tel:)/.test(href) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      if (href !== window.location.pathname + window.location.search) setIsNavigating(true);
    };
    document.addEventListener("click", handleLinkClick, { capture: true });
    return () => document.removeEventListener("click", handleLinkClick, { capture: true });
  }, []);

  if (!isNavigating) return null;
  return (
    <div role="progressbar" aria-label="Chargement de la page" className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px]">
      <div className="animate-nav-progress h-full rounded-r-full bg-[#5b8bff] shadow-[0_0_10px_rgba(91,139,255,.9)]" />
    </div>
  );
}
