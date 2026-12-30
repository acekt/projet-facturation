"use client"

import * as React from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { BrandMark } from "@workspace/ui/components/brand-logo"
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
  const isInstalling = update.status === "installing"

  // Une notification encore affichée (« Mise à jour reportée ») contredirait l'écran d'installation.
  React.useEffect(() => {
    if (isInstalling) toast.dismiss()
  }, [isInstalling])

  if (isInstalling) {
    return (
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="update-installing-title"
        className="on-photo fixed inset-0 z-[100] flex flex-col items-center justify-center gap-3 bg-(image:--menu-fond) p-8 text-center"
      >
        <BrandMark className="mb-3 size-[72px]" />
        <h2 id="update-installing-title" className="text-2xl font-bold tracking-[-0.022em]">
          Installation de la version {update.version}
        </h2>
        <p className="max-w-md text-sm text-sidebar-foreground">
          Facturier se ferme, puis se rouvre tout seul au bout de quelques minutes. N&apos;éteignez pas l&apos;ordinateur.
        </p>
        <Loader2 aria-hidden="true" className="mt-4 size-7 animate-spin text-soleil" />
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
        toast.info("Mise à jour reportée. Cliquez sur «\u00a0Redémarrer et installer\u00a0» quand vous serez prêt.")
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
