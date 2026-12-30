"use client"

import * as React from "react"

interface FittingRowsOptions {
  /** Hauteur d'une ligne, espace compris. */
  row: number
  /** Hauteur prise par l'en-tête du tableau et les marges. */
  head: number
  /** Avant la première mesure, et là où rien ne se mesure (tests). */
  fallback: number
  min?: number
  max?: number
}

/**
 * Nombre de lignes qui tiennent dans la zone : chaque page d'une liste s'affiche entière, sans second ascenseur. La
 * référence se pose sur la zone de contenu, dont la hauteur ne dépend pas du nombre de lignes.
 */
export function useFittingRows({ row, head, fallback, min = 4, max = 30 }: FittingRowsOptions): [React.RefCallback<HTMLElement>, number] {
  const [count, setCount] = React.useState(fallback)
  const ref = React.useCallback(
    (element: HTMLElement | null) => {
      if (!element || typeof ResizeObserver === "undefined") return
      const measure = () => {
        const height = element.clientHeight
        if (height > 0) setCount(Math.min(max, Math.max(min, Math.floor((height - head) / row))))
      }
      measure()
      const observer = new ResizeObserver(measure)
      observer.observe(element)
      return () => observer.disconnect()
    },
    [row, head, min, max]
  )
  return [ref, count]
}
