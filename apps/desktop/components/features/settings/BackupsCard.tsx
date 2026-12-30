"use client"

import * as React from "react"
import { Archive, CircleAlert, CircleCheck, HardDriveDownload, Loader2, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { IconBubble, TONE_SOFT } from "@workspace/ui/components/icon-tile"
import { cancelRestoreAction, createManualBackupAction, dismissRestoreResultAction } from "@/app/actions/restore.actions"
import { CardEmpty, CardLink, SectionCard } from "@/components/features/common/SectionCard"
import { RestoreBackupDialog } from "@/components/features/settings/RestoreBackupDialog"
import type { BackupsState } from "@/lib/hooks/useBackups"
import { allowPageUnload } from "@/lib/navigation-guard"
import type { RestoreStatus } from "@/lib/restore"
import { cn } from "@/lib/utils"
import { formatTimestamp } from "@/lib/utils/date-time"
import { backupLabel, backupTitle, formatBackupSize } from "@/lib/utils/protection"

const SHOWN = 5

/** Dernières sauvegardes, sauvegarde immédiate et accès à la restauration (ADR-0105, lot D). Administrateur seulement. */
export function BackupsCard({ state, className }: { state: BackupsState; className?: string }) {
  const { backups, status, error, reload } = state
  const [backingUp, setBackingUp] = React.useState(false)
  const [restoreOpen, setRestoreOpen] = React.useState(false)

  const backupNow = async () => {
    if (backingUp) return
    setBackingUp(true)
    try {
      const res = await createManualBackupAction()
      if (!res.success) {
        toast.error(res.error || "La sauvegarde a échoué.")
        return
      }
      toast.success("Sauvegarde créée et vérifiée.")
      await reload()
    } catch {
      toast.error("La sauvegarde a échoué.")
    } finally {
      setBackingUp(false)
    }
  }

  return (
    <SectionCard
      title="Sauvegardes"
      hint="Une par jour, au premier lancement, puis vérifiée."
      className={cn("flex flex-col", className)}
      action={
        <Button variant="soft" onClick={() => void backupNow()} disabled={backingUp || Boolean(status.pending)}>
          {backingUp ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <HardDriveDownload aria-hidden="true" />}
          {backingUp ? "En cours…" : "Sauvegarder"}
        </Button>
      }
    >
      <div className="flex flex-1 flex-col gap-4 pt-2">
        <RestoreNotices status={status} onChanged={reload} />

        {error ? (
          <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium text-destructive">{error}</span>
            <Button variant="outline" size="sm" onClick={() => void reload()}>
              Réessayer
            </Button>
          </div>
        ) : backups === null ? (
          <p className="text-sm text-muted-foreground">Lecture des sauvegardes…</p>
        ) : backups.length === 0 ? (
          <CardEmpty icon={<Archive aria-hidden="true" className="size-5 shrink-0" />}>Aucune sauvegarde sur ce poste pour le moment.</CardEmpty>
        ) : (
          <ul aria-label="Dernières sauvegardes" className="divide-y divide-border">
            {backups.slice(0, SHOWN).map((backup) => (
              <li key={backup.filename} className="flex items-center gap-3 py-2.5 first:pt-0">
                <IconBubble icon={Archive} tone="turquoise" />
                <span className="min-w-0 text-sm">
                  <span className="block font-semibold text-foreground">{backupTitle(backup)}</span>
                  <span className="block text-muted-foreground">
                    {backupLabel(backup.label)}, {formatBackupSize(backup.sizeBytes)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}

        {backups !== null && backups.length > 0 && !status.pending && (
          <CardLink className="mt-auto -ml-1.5 self-start" onClick={() => setRestoreOpen(true)}>
            Restaurer une sauvegarde
          </CardLink>
        )}
      </div>
      <RestoreBackupDialog open={restoreOpen} onOpenChange={setRestoreOpen} backups={backups ?? []} onScheduled={reload} />
    </SectionCard>
  )
}

/** Restauration en attente du redémarrage, ou compte rendu de la dernière. */
function RestoreNotices({ status, onChanged }: { status: RestoreStatus; onChanged: () => Promise<void> }) {
  const [restarting, setRestarting] = React.useState(false)
  const canRelaunch = typeof window !== "undefined" && typeof window.electron?.relaunch === "function"
  const { pending, lastResult } = status

  const cancel = async () => {
    const res = await cancelRestoreAction()
    if (!res.success) {
      toast.error(res.error || "L'annulation a échoué.")
      return
    }
    toast.success("Restauration annulée\u00a0: vos données actuelles sont conservées.")
    await onChanged()
  }

  const relaunch = async () => {
    setRestarting(true)
    try {
      // Sinon l'avertissement « modifications non enregistrées » du navigateur bloquerait la fermeture.
      allowPageUnload()
      await window.electron?.relaunch?.()
    } catch {
      setRestarting(false)
      toast.error("Redémarrage impossible\u00a0: fermez puis relancez Facturier.")
    }
  }

  const succeeded = lastResult?.status === "success"
  return (
    <>
      {lastResult && (
        <div role={succeeded ? "status" : "alert"} className={cn("rounded-xl px-4 py-3 text-sm", TONE_SOFT[succeeded ? "turquoise" : "corail"])}>
          <p className="flex items-center gap-2 font-semibold">
            {succeeded ? <CircleCheck aria-hidden="true" className="size-[18px] shrink-0" /> : <CircleAlert aria-hidden="true" className="size-[18px] shrink-0" />}
            {succeeded ? "Sauvegarde restaurée" : "Restauration non appliquée"}
          </p>
          <p className="pt-1 break-words">
            {succeeded
              ? `Le ${formatTimestamp(lastResult.at)}. Les données remplacées sont conservées à côté.`
              : `Le ${formatTimestamp(lastResult.at)}${lastResult.error ? ` : ${lastResult.error}` : ""}. Vos données n'ont pas été modifiées.`}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="mt-2.5"
            onClick={async () => {
              await dismissRestoreResultAction()
              await onChanged()
            }}
          >
            J&apos;ai compris
          </Button>
        </div>
      )}
      {pending && (
        <div role="status" className={cn("rounded-xl px-4 py-3 text-sm", TONE_SOFT.ambre)}>
          <p className="flex items-center gap-2 font-semibold">
            <RotateCcw aria-hidden="true" className="size-[18px] shrink-0" />
            Restauration prête
          </p>
          <p className="pt-1 text-pretty">
            Demandée le {formatTimestamp(pending.requestedAt)}. Elle s&apos;applique au redémarrage&nbsp;: ce que vous saisissez d&apos;ici là sera
            remplacé.
          </p>
          <div className="flex flex-wrap gap-2 pt-2.5">
            {canRelaunch ? (
              <Button size="sm" onClick={() => void relaunch()} disabled={restarting}>
                {restarting && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
                Redémarrer maintenant
              </Button>
            ) : (
              <p className="basis-full font-medium">Fermez puis relancez Facturier pour l&apos;appliquer.</p>
            )}
            <Button size="sm" variant="outline" onClick={() => void cancel()} disabled={restarting}>
              Annuler la restauration
            </Button>
          </div>
        </div>
      )}
    </>
  )
}
