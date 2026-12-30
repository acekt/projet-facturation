"use client"

import * as React from "react"
import { useFittingRows } from "@/lib/hooks/useFittingRows"
import { useRendered } from "@/lib/hooks/useRendered"
import { useRevealCreated } from "@/hooks/use-reveal-created"

/** Lignes et cartes : trois rangées de trois. Le tableau, lui, montre autant de lignes qu'il en tient. */
const CARDS_PER_PAGE = 9

/**
 * Page affichée d'une liste et élément montré dans l'aperçu voisin (ADR-0109). `resetKey` réunit la recherche, les filtres
 * et le tri : quand il change, la liste revient à sa première page. `ready` : faux tant qu'une recherche est en attente.
 */
export function useListPage<T extends { id: string }>(items: T[], view: "table" | "horizontal" | "block", resetKey: string, ready = true) {
  const [bodyRef, fittingRows] = useFittingRows({ row: 50, head: 48, fallback: CARDS_PER_PAGE })
  const perPage = view === "table" ? fittingRows : CARDS_PER_PAGE
  const [page, setPage] = React.useState(1)
  /** Élément choisi ; sans choix, le premier de la page. */
  const [chosenId, setChosenId] = React.useState<string | null>(null)
  const [previewRef, isPreviewShown] = useRendered()

  const totalPages = Math.max(1, Math.ceil(items.length / perPage))
  // Après une suppression ou un agrandissement de la fenêtre, la page demandée peut ne plus exister.
  const currentPage = Math.min(page, totalPages)

  React.useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  React.useEffect(() => {
    setPage(1)
  }, [resetKey])

  // Après la remise à la première page : un élément créé reste visible même s'il a fallu lever un filtre.
  const revealPage = useRevealCreated(items, perPage, setPage, ready)
  const reveal = React.useCallback(
    (id: string) => {
      setChosenId(id)
      revealPage(id)
    },
    [revealPage]
  )

  const visible = items.slice((currentPage - 1) * perPage, currentPage * perPage)
  return {
    /** À poser sur la zone de contenu (`ListPanel bodyRef`). */
    bodyRef,
    visible,
    chosen: visible.find((item) => item.id === chosenId) ?? visible[0],
    choose: setChosenId,
    /** Après une création : va à la page de l'élément et le choisit. */
    reveal,
    /** À poser sur l'aperçu : il est masqué quand la fenêtre est étroite, la ligne ouvre alors la fiche. */
    previewRef,
    isPreviewShown,
    pagination: { currentPage, totalPages, onPageChange: setPage, totalItems: items.length },
  }
}
