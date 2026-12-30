"use client"

import * as React from "react"
import { HardDriveDownload, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading, PopoverRow } from "@workspace/ui/components/popover-parts"
import { createManualBackupAction, getBackupsForRestoreAction } from "@/app/actions/restore.actions"
import { requestCloudSync } from "@/components/cloud-sync-runner"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { useCloudState } from "@/lib/hooks/useCloudState"
import { Permissions, type AppRole } from "@/lib/permissions"
import { describeDataStatus } from "@/lib/utils/data-status"
import { formatTimestampRelative } from "@/lib/utils/date-time"

/** État de la synchronisation et des sauvegardes : la réponse à « mes données sont-elles à l'abri ? ». */
export function DataStatusMenu({
  role,
  onNavigate,
  triggerVariant,
}: {
  role: AppRole
  onNavigate?: (page: string) => void
  triggerVariant: "glass" | "outline"
}) {
  const [open, setOpen] = React.useState(false)
  const { state, refresh } = useCloudState(Permissions.manageSyncIssues(role))
  const [lastBackupAt, setLastBackupAt] = React.useState<string | null | undefined>(undefined)
  const [busy, setBusy] = React.useState<"sync" | "backup" | null>(null)
  const canBackup = Permissions.restoreBackup(role)

  const loadBackups = React.useCallback(async () => {
    if (!canBackup) return
    const res = await getBackupsForRestoreAction().catch(() => null)
    setLastBackupAt(res?.success ? (res.data.backups.map((b) => b.createdAt).sort().at(-1) ?? null) : undefined)
  }, [canBackup])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) {
      void refresh()
      void loadBackups()
    }
  }

  const syncNow = async () => {
    setBusy("sync")
    try {
      await requestCloudSync()
      await refresh()
    } finally {
      setBusy(null)
    }
  }

  const backupNow = async () => {
    setBusy("backup")
    try {
      const res = await createManualBackupAction()
      if (!res.success) toast.error(res.error || "La sauvegarde a échoué.")
      else toast.success("Sauvegarde créée et vérifiée.")
      await loadBackups()
    } finally {
      setBusy(null)
    }
  }

  const { label, icon: Icon, title, hint } = describeDataStatus(state)

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant={triggerVariant} aria-label={`État des données : ${label.toLowerCase()}`} className="px-3.5 @max-[770px]/barre:w-(--commande) @max-[770px]/barre:px-0">
          <Icon aria-hidden="true" />
          <span className="@max-[770px]/barre:hidden">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="État des données" className="w-85">
        <PopoverHeading title={title} hint={hint} />
        {state?.enabled && (
          <PopoverRow label="Dernière synchronisation" value={state.lastSyncAt ? formatTimestampRelative(state.lastSyncAt) : "jamais"} />
        )}
        {canBackup && lastBackupAt !== undefined && (
          <PopoverRow label="Dernière sauvegarde" value={lastBackupAt ? formatTimestampRelative(lastBackupAt) : "aucune"} />
        )}
        {state?.failures !== null && state?.failures !== undefined && (
          <PopoverRow
            label="Envois refusés"
            value={state.failures === 0 ? <span className="text-turquoise-ink">aucun</span> : <span className="text-corail-ink">{state.failures}</span>}
          />
        )}
        <div className="flex flex-col gap-2 pt-2.5">
          {state?.enabled && state.connected && (
            <Button variant="outline" onClick={() => void syncNow()} disabled={busy !== null}>
              {busy === "sync" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <RefreshCw aria-hidden="true" />}
              {busy === "sync" ? "Synchronisation…" : "Synchroniser maintenant"}
            </Button>
          )}
          {canBackup && (
            <Button variant="soft" onClick={() => void backupNow()} disabled={busy !== null}>
              {busy === "backup" ? <Loader2 className="animate-spin" aria-hidden="true" /> : <HardDriveDownload aria-hidden="true" />}
              {busy === "backup" ? "Sauvegarde en cours…" : "Sauvegarder maintenant"}
            </Button>
          )}
          {canBackup && onNavigate && (
            <Button
              variant="link"
              size="sm"
              onClick={() => {
                setOpen(false)
                dispatchCommandNavigation(onNavigate, "settings", undefined, "security")
              }}
            >
              Synchronisation et sauvegardes
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
