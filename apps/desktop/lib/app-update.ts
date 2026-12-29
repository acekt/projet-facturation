"use client"

import * as React from "react"
import { allowPageUnload } from "@/lib/navigation-guard"
import type { IUpdateProgressPayload, IUpdateStatusPayload } from "@/types/electron"

/**
 * Mise à jour de l'application, côté écran (ADR-0107). Une seule source pour le bouton de la barre du haut, la
 * fenêtre de redémarrage et Paramètres : l'état appartient au processus principal, il est seulement recopié ici.
 */
const IDLE: IUpdateStatusPayload = { status: "idle" }

let current: IUpdateStatusPayload = IDLE
let disconnect: (() => void) | null = null
const listeners = new Set<() => void>()

function publish(next: IUpdateStatusPayload) {
  current = next
  listeners.forEach((listener) => listener())
}

function connect(): () => void {
  const updater = window.electron?.updater
  if (!updater) return () => {}
  // Un événement reçu pendant la lecture initiale est plus récent que la réponse : il l'emporte.
  let receivedEvent = false
  const offStatus = updater.onStatus((data: IUpdateStatusPayload) => {
    receivedEvent = true
    publish(data)
  })
  const offProgress = updater.onProgress((data: IUpdateProgressPayload) => {
    receivedEvent = true
    publish({ ...current, status: "downloading", percent: data.percent })
  })
  updater
    .getState()
    .then((state) => {
      if (!receivedEvent && state) publish(state)
    })
    .catch(() => {})
  return () => {
    offStatus()
    offProgress()
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  if (!disconnect) disconnect = connect()
  return () => {
    listeners.delete(listener)
    if (listeners.size > 0) return
    disconnect?.()
    disconnect = null
    current = IDLE
  }
}

export function useAppUpdate(): IUpdateStatusPayload {
  return React.useSyncExternalStore(subscribe, () => current, () => IDLE)
}

/** Télécharge la version proposée, puis redémarre pour l'installer (voir `UpdateRestartPrompt`). */
export async function startUpdate(): Promise<{ success: boolean; error?: string }> {
  const updater = window.electron?.updater
  if (!updater) return { success: false, error: "Les mises à jour ne sont disponibles que dans l'application installée." }
  try {
    return await updater.download({ restartWhenReady: true })
  } catch {
    return { success: false, error: "Le téléchargement de la mise à jour n'a pas démarré. Réessayez." }
  }
}

/** Ferme Facturier, installe la version téléchargée et rouvre l'application. */
export async function installUpdate(): Promise<{ success: boolean; error?: string }> {
  const updater = window.electron?.updater
  if (!updater) return { success: false, error: "Les mises à jour ne sont disponibles que dans l'application installée." }
  // La perte d'une saisie a déjà été confirmée : la fenêtre doit pouvoir se fermer.
  allowPageUnload()
  try {
    return await updater.install()
  } catch {
    return { success: false, error: "La mise à jour n'a pas pu être lancée. Réessayez." }
  }
}

/** « 180 Mo », ou null si la taille n'est pas connue. */
export function formatUpdateSize(bytes: number | undefined): string | null {
  if (!bytes || bytes <= 0) return null
  return `${Math.max(1, Math.round(bytes / 1_000_000))} Mo`
}
