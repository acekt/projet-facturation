"use client"

import * as React from "react"

/**
 * Dit si un élément masqué par la feuille de style (aperçu d'une liste trop étroite) est réellement affiché. La règle
 * de largeur reste écrite une seule fois, dans les classes de l'élément.
 */
export function useRendered(): [React.RefCallback<HTMLElement>, boolean] {
  const [rendered, setRendered] = React.useState(false)
  const ref = React.useCallback((element: HTMLElement | null) => {
    if (!element || typeof ResizeObserver === "undefined") return
    const check = () => setRendered(element.offsetParent !== null)
    check()
    const observer = new ResizeObserver(check)
    observer.observe(element)
    return () => {
      observer.disconnect()
      setRendered(false)
    }
  }, [])
  return [ref, rendered]
}
