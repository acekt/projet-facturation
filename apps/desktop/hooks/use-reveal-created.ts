"use client";

import * as React from "react";

/**
 * M08-024 : après une création, affiche la page de la liste qui contient le nouvel élément.
 *
 * Les listes sont paginées (9 éléments par page) : sans ce mécanisme, un client ou un service créé pouvait
 * rester hors de la page affichée, et l'utilisateur pensait que la création n'avait pas abouti.
 *
 * @param items      la liste telle qu'elle est affichée (filtrée et triée), avant pagination
 * @param pageSize   nombre d'éléments par page
 * @param setPage    sélection de la page affichée
 * @param ready      faux tant que la liste affichée n'est pas à jour (ex. recherche en cours de temporisation)
 * @returns          `reveal(id)`, à appeler juste après l'ajout de l'élément dans le magasin
 */
export function useRevealCreated<T extends { id: string }>(
  items: T[],
  pageSize: number,
  setPage: (page: number) => void,
  ready = true
): (id: string) => void {
  const [pendingId, setPendingId] = React.useState<string | null>(null);

  const [scrollToId, setScrollToId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!pendingId || !ready) return;
    const index = items.findIndex((item) => item.id === pendingId);
    if (index === -1) return;
    setPage(Math.floor(index / pageSize) + 1);
    setScrollToId(pendingId);
    setPendingId(null);
  }, [pendingId, ready, items, pageSize, setPage]);

  // Défilement jusqu'à l'élément (attribut `data-entity-id` des vues) et brève mise en évidence.
  React.useEffect(() => {
    if (!scrollToId) return;
    const timer = setTimeout(() => {
      const selector = `[data-entity-id="${scrollToId.replace(/["\\]/g, "\\$&")}"]`;
      const element = document.querySelector<HTMLElement>(selector);
      element?.scrollIntoView?.({ block: "center", behavior: "smooth" });
      element?.animate?.(
        [{ boxShadow: "0 0 0 3px rgba(37, 99, 235, 0.65)" }, { boxShadow: "0 0 0 0 rgba(37, 99, 235, 0)" }],
        { duration: 2200, easing: "ease-out" }
      );
      setScrollToId(null);
    }, 200);
    return () => clearTimeout(timer);
  }, [scrollToId]);

  return React.useCallback((id: string) => setPendingId(id), []);
}
