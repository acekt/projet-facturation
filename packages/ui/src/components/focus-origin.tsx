'use client'

import * as React from 'react'

/** Bouton à l'origine d'une fenêtre. Pour un choix de menu ou de bulle, qui va disparaître : le bouton qui l'a ouvert. */
function originOf(active: Element | null): HTMLElement | null {
  if (!(active instanceof HTMLElement) || active === document.body) return null
  const floating = active.closest<HTMLElement>('[role="menu"], [data-slot="popover-content"]')
  if (!floating) return active
  return floating.getAttribute('role') === 'menu'
    ? document.getElementById(floating.getAttribute('aria-labelledby') ?? '')
    : document.querySelector<HTMLElement>(`[aria-controls="${floating.id}"]`)
}

/** Boutons à qui rendre le focus, dans l'ordre d'essai. */
type Origins = React.RefObject<HTMLElement[]>

/** Fenêtres ouvertes, la plus récente en dernier. */
const openWindows: Origins[] = []

/** Monté avec le contenu de la fenêtre : lu avant que le focus n'y entre, même quand un champ a `autoFocus`. */
function FocusOrigin({ origins }: { origins: Origins }) {
  React.useState(() => {
    if (typeof document === 'undefined') return
    const origin = originOf(document.activeElement)
    origins.current = origin ? [origin] : []
  })
  React.useEffect(() => {
    openWindows.push(origins)
    return () => {
      openWindows.splice(openWindows.indexOf(origins), 1)
    }
  }, [origins])
  return null
}

/**
 * Rend le focus au bouton d'origine quand une fenêtre se ferme. Radix ne le rend qu'à un `DialogTrigger` ; ici les
 * fenêtres s'ouvrent par un état, et le clavier repartait du haut de la page.
 */
export function useFocusOrigin(onCloseAutoFocus?: (event: Event) => void) {
  const origins = React.useRef<HTMLElement[]>([])
  return {
    probe: <FocusOrigin origins={origins} />,
    onCloseAutoFocus: (event: Event) => {
      onCloseAutoFocus?.(event)
      if (event.defaultPrevented) return
      const active = document.activeElement
      if (active && active !== document.body) {
        // La page a déjà placé le focus ailleurs (ligne créée, champ en erreur) : il y reste. S'il est dans la fenêtre qui
        // remplace celle-ci (« Réinitialiser », puis le mot de passe), elle le rendra à son tour au même bouton.
        if (active.closest('[role="dialog"], [role="alertdialog"]')) openWindows.at(-1)?.current.push(...origins.current)
        return
      }
      const isGivenBack = origins.current.some((element) => {
        if (element.isConnected) element.focus()
        return document.activeElement === element
      })
      if (isGivenBack) event.preventDefault()
    },
  }
}
