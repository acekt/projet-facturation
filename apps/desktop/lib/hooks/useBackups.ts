"use client"

import * as React from "react"
import { getBackupsForRestoreAction } from "@/app/actions/restore.actions"
import type { RestoreStatus } from "@/lib/restore"
import type { BackupItem } from "@/lib/utils/protection"

const NO_RESTORE: RestoreStatus = { pending: null, lastResult: null }

/** Sauvegardes du poste, de la plus récente à la plus ancienne, et restauration en attente. Administrateur seulement. */
export function useBackups(enabled: boolean) {
  /** Nul pendant la première lecture. */
  const [backups, setBackups] = React.useState<BackupItem[] | null>(null)
  const [status, setStatus] = React.useState<RestoreStatus>(NO_RESTORE)
  const [error, setError] = React.useState<string | null>(null)

  const reload = React.useCallback(async () => {
    if (!enabled) return
    const res = await getBackupsForRestoreAction().catch(() => null)
    if (!res?.success) {
      setError(res?.error || "Les sauvegardes n'ont pas pu être lues.")
      return
    }
    setError(null)
    setBackups(res.data.backups)
    setStatus(res.data.status)
  }, [enabled])

  React.useEffect(() => {
    void reload()
  }, [reload])

  return { backups, status, error, reload }
}

export type BackupsState = ReturnType<typeof useBackups>
