"use client"

import * as React from "react"
import { getCloudSyncStatusAction } from "@/app/actions/sync.actions"
import { getSyncIssuesAction } from "@/app/actions/sync-issues.actions"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { useStore } from "@/lib/store"
import type { CloudState } from "@/lib/utils/data-status"

/**
 * État réel de la copie dans le Cloud, relu à chaque synchronisation et à chaque changement de session. Même source pour
 * la bulle « Données » et pour Paramètres. `withIssues` : l'administrateur voit aussi le nombre de lignes refusées.
 */
export function useCloudState(withIssues: boolean): { state: CloudState | null; refresh: () => Promise<void> } {
  const isDataLoaded = useStore((store) => store.isDataLoaded)
  const [state, setState] = React.useState<CloudState | null>(null)

  const refresh = React.useCallback(async () => {
    const enabled = await supabaseSession.ensureEnabled()
    const [status, issues] = await Promise.all([
      enabled ? getCloudSyncStatusAction().catch(() => null) : null,
      enabled && withIssues ? getSyncIssuesAction().catch(() => null) : null,
    ])
    setState({
      enabled,
      connected: supabaseSession.isReady || supabaseSession.isAuthenticated ? supabaseSession.isAuthenticated : null,
      lastSyncAt: status?.success ? status.data.lastSyncAt : null,
      lastError: status?.success ? status.data.lastError : null,
      lastErrorAt: status?.success ? status.data.lastErrorAt : null,
      failures: issues?.success ? issues.data.failures.length : null,
    })
  }, [withIssues])

  // Après le chargement des données : l'affichage de l'application passe avant cette information.
  React.useEffect(() => {
    if (!isDataLoaded) return
    void refresh()
    const onRefresh = () => void refresh()
    window.addEventListener("facturier:hub-refresh", onRefresh)
    const unsubscribe = supabaseSession.onSessionChange(onRefresh)
    return () => {
      window.removeEventListener("facturier:hub-refresh", onRefresh)
      unsubscribe()
    }
  }, [isDataLoaded, refresh])

  return { state, refresh }
}
