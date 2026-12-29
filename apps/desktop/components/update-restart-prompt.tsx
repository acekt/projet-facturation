"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { installUpdate, useAppUpdate } from "@/lib/app-update"
import { hasUnsavedChanges } from "@/lib/navigation-guard"

const COUNTDOWN_SECONDS = 10

/**
 * Fin de la mise à jour demandée par le bouton (ADR-0107) : compte à rebours, puis redémarrage. Si une saisie est en
 * cours (formulaire modifié ou fenêtre ouverte), rien ne redémarre tout seul : l'utilisateur choisit.
 */
export function UpdateRestartPrompt() {
  const update = useAppUpdate()
  const open = update.status === "downloaded" && Boolean(update.restartWhenReady)

  if (update.status === "installing") {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="update-installing-title"
        className="fixed inset-0 z-[100] flex flex-col items-center justify-center gap-4 bg-background p-8 text-center"
      >
        <Loader2 aria-hidden="true" className="h-10 w-10 animate-spin text-primary" />
        <h2 id="update-installing-title" className="text-xl font-semibold text-foreground">
          Installation de la version {update.version}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          Facturier se ferme, puis se rouvre tout seul au bout de quelques minutes. N&apos;éteignez pas l&apos;ordinateur.
        </p>
      </div>
    )
  }

  return open ? <RestartDialog version={update.version} /> : null
}

function RestartDialog({ version }: { version?: string }) {
  // Lu une seule fois, à l'ouverture : ensuite, la fenêtre bloque toute autre saisie.
  const [workInProgress] = React.useState(
    () => hasUnsavedChanges() || document.querySelector('[role="dialog"], [role="alertdialog"]') !== null
  )
  const [remaining, setRemaining] = React.useState(COUNTDOWN_SECONDS)
  const startedRef = React.useRef(false)

  const install = React.useCallback(async () => {
    if (startedRef.current) return false
    startedRef.current = true
    const res = await installUpdate()
    if (!res.success) {
      startedRef.current = false
      toast.error(res.error)
    }
    // Fermée par le changement d'état du processus principal, jamais par le clic lui-même.
    return false
  }, [])

  React.useEffect(() => {
    if (workInProgress) return
    if (remaining <= 0) {
      void install()
      return
    }
    const timer = setTimeout(() => setRemaining((n) => n - 1), 1000)
    return () => clearTimeout(timer)
  }, [remaining, workInProgress, install])

  return (
    <ConfirmDialog
      open
      onOpenChange={() => {
        if (startedRef.current) return
        void window.electron?.updater?.postpone()
        toast.info("Mise à jour reportée. Cliquez sur « Redémarrer et installer » quand vous serez prêt.")
      }}
      title={`La version ${version} est prête`}
      description={
        workInProgress ? (
          "Une saisie est en cours : enregistrez-la avant de redémarrer, sinon elle sera perdue."
        ) : (
          <>
            Facturier redémarre dans <span className="font-semibold tabular-nums text-foreground">{Math.max(remaining, 0)} s</span> pour
            l&apos;installer. Vos données restent sur ce poste.
          </>
        )
      }
      tone="default"
      cancelLabel="Plus tard"
      confirmLabel="Redémarrer maintenant"
      pendingLabel="Redémarrage…"
      onConfirm={install}
    />
  )
}
