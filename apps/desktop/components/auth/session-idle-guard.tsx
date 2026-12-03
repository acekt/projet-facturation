"use client"

import * as React from "react"
import { useStore } from "@/lib/store"
import { logoutUser, touchSessionActivity } from "@/app/actions/auth.actions"
import { supabaseSession } from "@/lib/auth/supabaseSession"

/** Intervalle minimal entre deux signalements d'activité au serveur. */
const TOUCH_INTERVAL_MS = 60_000
/** Fréquence de vérification de l'inactivité (couvre aussi le réveil après une mise en veille). */
const CHECK_INTERVAL_MS = 15_000
const ACTIVITY_EVENTS = ["mousedown", "keydown", "wheel", "touchstart", "mousemove", "scroll"] as const

/**
 * Délai d'inactivité de session (Paramètres > Sécurité ; mission 09, lot 1, constat C1).
 * Le réglage était enregistré mais appliqué nulle part : la session restait ouverte 7 jours.
 *
 * - Observe l'activité réelle (clavier, souris, défilement) et la signale au serveur au plus une fois par minute.
 * - Au-delà du délai sans activité, ferme la session (trace d'audit « Déconnexion automatique après inactivité »)
 *   et ramène à la connexion.
 * - Le serveur applique la même règle de son côté : une session inactive est refusée même si l'écran est resté ouvert.
 */
export function SessionIdleGuard() {
  const configuredTimeout = useStore((state) => state.settings?.sessionTimeout)
  const userId = useStore((state) => state.user?.id)
  const [serverTimeout, setServerTimeout] = React.useState<number | null | undefined>(undefined)
  const lastActivityRef = React.useRef(Date.now())
  const lastTouchRef = React.useRef(0)
  const loggingOutRef = React.useRef(false)

  // Le délai du serveur fait foi ; à défaut, celui des paramètres chargés ; défaut 60 min ; 0 = jamais.
  const timeoutMinutes =
    serverTimeout !== undefined
      ? serverTimeout
      : typeof configuredTimeout === "number"
        ? (configuredTimeout > 0 ? configuredTimeout : null)
        : 60

  const expire = React.useCallback(async () => {
    if (loggingOutRef.current) return
    loggingOutRef.current = true
    await Promise.allSettled([supabaseSession.logout(), logoutUser("idle")])
    window.location.href = "/login?reason=idle"
  }, [])

  const touch = React.useCallback(async () => {
    lastTouchRef.current = Date.now()
    try {
      const res = await touchSessionActivity()
      if (res.success) {
        setServerTimeout(res.data.timeoutMinutes)
        if (!res.data.active) void expire()
      }
    } catch {
      // Serveur momentanément indisponible : la vérification locale continue.
    }
  }, [expire])

  // Premier signalement à l'ouverture de l'application (récupère aussi le délai du serveur).
  React.useEffect(() => {
    if (!userId) return
    lastActivityRef.current = Date.now()
    void touch()
  }, [userId, touch])

  React.useEffect(() => {
    if (!userId) return
    const onActivity = () => {
      const now = Date.now()
      lastActivityRef.current = now
      if (now - lastTouchRef.current >= TOUCH_INTERVAL_MS) void touch()
    }
    for (const evt of ACTIVITY_EVENTS) window.addEventListener(evt, onActivity, { passive: true })
    return () => {
      for (const evt of ACTIVITY_EVENTS) window.removeEventListener(evt, onActivity)
    }
  }, [userId, touch])

  React.useEffect(() => {
    if (!userId || !timeoutMinutes) return
    const check = () => {
      if (Date.now() - lastActivityRef.current >= timeoutMinutes * 60_000) void expire()
    }
    const timer = setInterval(check, CHECK_INTERVAL_MS)
    document.addEventListener("visibilitychange", check)
    return () => {
      clearInterval(timer)
      document.removeEventListener("visibilitychange", check)
    }
  }, [userId, timeoutMinutes, expire])

  return null
}
