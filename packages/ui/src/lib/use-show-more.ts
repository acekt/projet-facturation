"use client"

import * as React from "react"

/** Début d'une liste, puis la suite à la demande : une fiche reste courte même pour un client de dix ans. */
export function useShowMore<T>(items: readonly T[], step: number, resetKey: string) {
  const [shown, setShown] = React.useState(step)
  React.useEffect(() => setShown(step), [resetKey, step])
  return {
    visible: items.slice(0, shown),
    remaining: Math.max(0, items.length - shown),
    showMore: () => setShown((count) => count + step),
  }
}
