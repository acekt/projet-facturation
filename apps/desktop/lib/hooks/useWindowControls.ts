"use client"

import * as React from "react"

type Tone = "light" | "dark"

/** Écrans affichés, du plus ancien au plus récent : celui du dessus décide, puis rend la main en se fermant. */
const screens: { tone: Tone }[] = []

function apply(): void {
  const top = screens.at(-1)
  if (top) window.electron?.setWindowControls?.(top.tone).catch(() => {})
}

/**
 * Boutons réduire, agrandir et fermer : Windows les dessine par-dessus la page (ADR-0109). `light` sur la photo, le bleu
 * et le thème sombre, `dark` sur les pages claires. Sans effet dans un navigateur.
 */
export function useWindowControls(tone: Tone): void {
  const [screen] = React.useState<{ tone: Tone }>(() => ({ tone }))
  React.useEffect(() => {
    screens.push(screen)
    return () => {
      screens.splice(screens.indexOf(screen), 1)
      apply()
    }
  }, [screen])
  React.useEffect(() => {
    screen.tone = tone
    apply()
  }, [screen, tone])
}
