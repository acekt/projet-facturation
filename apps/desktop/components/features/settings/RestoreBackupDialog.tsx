"use client"

import * as React from "react"
import { Archive, CircleAlert, DatabaseBackup, Loader2, RotateCcw, TriangleAlert } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { IconBubble, IconTile } from "@workspace/ui/components/icon-tile"
import { Input } from "@workspace/ui/components/input"
import { inspectBackupAction, scheduleRestoreAction } from "@/app/actions/restore.actions"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { DetailsDialog, DetailsNote, DetailsRows } from "@/components/features/common/DetailsDialog"
import { FieldRow } from "@/components/features/common/FieldRow"
import type { BackupInspection } from "@/lib/restore"
import { RESTORE_CONFIRMATION_WORD } from "@/lib/restore-shared"
import { cn, formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { formatDayInWords, formatTimestamp } from "@/lib/utils/date-time"
import { backupLabel, backupTitle, formatBackupSize, type BackupItem } from "@/lib/utils/protection"

/**
 * Restauration d'une sauvegarde (ADR-0105, lot D) : on choisit, Facturier vérifie le fichier et montre ce qu'il contient,
 * puis on confirme en toutes lettres. L'échange se fait au redémarrage ; l'état actuel est sauvegardé avant.
 */
export function RestoreBackupDialog({
  open,
  onOpenChange,
  backups,
  onScheduled,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  backups: BackupItem[]
  onScheduled: () => Promise<void>
}) {
  const [selected, setSelected] = React.useState<BackupItem | null>(null)
  const [inspection, setInspection] = React.useState<BackupInspection | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [confirming, setConfirming] = React.useState(false)
  // Une seconde sauvegarde choisie pendant la vérification de la première : seule la dernière réponse compte.
  const requestRef = React.useRef(0)

  const handleOpenChange = (next: boolean) => {
    onOpenChange(next)
    if (next) return
    requestRef.current += 1
    setSelected(null)
    setInspection(null)
    setError(null)
  }

  const inspect = async (backup: BackupItem) => {
    const request = ++requestRef.current
    setSelected(backup)
    setInspection(null)
    setError(null)
    const res = await inspectBackupAction(backup.filename).catch(() => null)
    if (request !== requestRef.current) return
    if (res?.success) setInspection(res.data)
    else setError(res?.error || "Cette sauvegarde n'a pas pu être vérifiée.")
  }

  const restorable = inspection !== null && inspection.problems.length === 0

  return (
    <>
      <DetailsDialog
        open={open}
        onOpenChange={handleOpenChange}
        media={<IconTile icon={DatabaseBackup} className="size-11 rounded-[14px]" />}
        title="Restaurer une sauvegarde"
        description="Les données de ce poste reviennent à l'état de la sauvegarde choisie."
        className="sm:max-w-[800px]"
        footer={
          <>
            <p className="mr-auto text-sm text-muted-foreground">L&apos;état actuel est sauvegardé avant.</p>
            <Button variant="outline" onClick={() => handleOpenChange(false)}>
              Fermer
            </Button>
            <Button variant="destructive" disabled={!restorable} onClick={() => setConfirming(true)}>
              <RotateCcw aria-hidden="true" />
              Restaurer
            </Button>
          </>
        }
      >
        <div className="grid gap-5 sm:grid-cols-2">
          <div role="group" aria-label="Sauvegardes disponibles" className="flex max-h-[372px] flex-col gap-1.5 overflow-y-auto overscroll-contain p-1 max-sm:max-h-[220px]">
            {backups.map((backup) => {
              const isSelected = backup.filename === selected?.filename
              return (
                <button
                  key={backup.filename}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => void inspect(backup)}
                  className={cn(
                    "flex shrink-0 cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-left text-sm transition-colors focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring",
                    isSelected ? "border-primary bg-primary-light" : "border-transparent hover:bg-surface-hover"
                  )}
                >
                  <IconBubble icon={Archive} tone={isSelected ? "royal" : "neutre"} />
                  <span className="min-w-0">
                    <span className="block font-semibold text-foreground">{backupTitle(backup)}</span>
                    <span className="block text-muted-foreground">
                      {backupLabel(backup.label)}, {formatBackupSize(backup.sizeBytes)}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <div aria-live="polite" className="min-h-[300px] rounded-2xl bg-surface-sunken px-5 py-4 text-sm">
            {!selected ? (
              <p className="text-pretty text-muted-foreground">Choisissez une sauvegarde&nbsp;: Facturier la vérifie et vous montre ce qu&apos;elle contient.</p>
            ) : error ? (
              <p className="font-medium text-destructive">{error}</p>
            ) : !inspection ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />
                Vérification du fichier…
              </p>
            ) : (
              <InspectionResult inspection={inspection} />
            )}
          </div>
        </div>
      </DetailsDialog>

      <ConfirmRestore
        backup={confirming ? selected : null}
        onClose={() => setConfirming(false)}
        onScheduled={async () => {
          handleOpenChange(false)
          await onScheduled()
        }}
      />
    </>
  )
}

function InspectionResult({ inspection }: { inspection: BackupInspection }) {
  const { counts, integrityOk, lastDocumentDate, problems, warnings } = inspection
  const count = (value: number | null) => (value === null ? "inconnu" : formatNumberOnly(value))
  return (
    <div className="space-y-3">
      <DetailsRows
        rows={[
          ["Fichier", <span key="etat" className={integrityOk ? "text-turquoise-ink" : "text-corail-ink"}>{integrityOk ? "Intact" : "Endommagé"}</span>],
          ...(integrityOk
            ? ([
                ["Factures", count(counts.invoices)],
                ["Devis", count(counts.quotes)],
                ["Clients", count(counts.clients)],
                ["Règlements", count(counts.payments)],
                ["Dernier document", lastDocumentDate ? formatDayInWords(lastDocumentDate, getLocalTodayIso(), "long") : "aucun"],
              ] as const)
            : []),
        ]}
      />
      {problems.map((problem) => (
        <DetailsNote key={problem} icon={CircleAlert} tone="corail">{problem}</DetailsNote>
      ))}
      {warnings.map((warning) => (
        <DetailsNote key={warning} icon={TriangleAlert} tone="ambre">{warning}</DetailsNote>
      ))}
    </div>
  )
}

function ConfirmRestore({ backup, onClose, onScheduled }: { backup: BackupItem | null; onClose: () => void; onScheduled: () => Promise<void> }) {
  const [word, setWord] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    setWord("")
    setError(null)
  }, [backup])

  const schedule = async () => {
    if (!backup) return false
    setError(null)
    const res = await scheduleRestoreAction(backup.filename, word).catch(() => null)
    if (!res?.success) {
      setError(res?.error || "La restauration n'a pas pu être préparée.")
      return false
    }
    toast.success("Restauration prête\u00a0: elle sera appliquée au redémarrage.", {
      description: `L'état actuel est gardé dans ${res.data.safetyBackup}.`,
    })
    await onScheduled()
  }

  return (
    <ConfirmDialog
      open={backup !== null}
      onOpenChange={(next) => !next && onClose()}
      title={`Restaurer la sauvegarde du ${formatTimestamp(backup?.createdAt)}\u00a0?`}
      description="Au redémarrage, les factures, devis et règlements saisis depuis seront retirés de ce poste. Si le poste est rattaché au Cloud, ceux déjà copiés reviendront à la synchronisation suivante."
      confirmLabel="Préparer la restauration"
      pendingLabel="Préparation…"
      confirmDisabled={word.trim().toUpperCase() !== RESTORE_CONFIRMATION_WORD}
      onConfirm={schedule}
    >
      <FieldRow id="restore-confirm" label={`Saisissez ${RESTORE_CONFIRMATION_WORD} pour confirmer`} error={error}>
        {(aria) => <Input {...aria} autoComplete="off" value={word} onChange={(event) => setWord(event.target.value)} />}
      </FieldRow>
    </ConfirmDialog>
  )
}
