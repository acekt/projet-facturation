"use client"

import * as React from "react"
import { DownloadCloud, Loader2, RotateCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { formatUpdateSize, installUpdate, startUpdate, useAppUpdate } from "@/lib/app-update"
import { requestNavigation } from "@/lib/navigation-guard"
import { cn } from "@/lib/utils"

/**
 * Bouton « Mettre à jour » (ADR-0107), visible dès qu'une version plus récente existe, sur l'écran de connexion comme
 * dans l'application. Un seul clic suffit : téléchargement, puis redémarrage et installation.
 */
export function UpdateButton({ onPhoto = false, className }: { onPhoto?: boolean; className?: string }) {
  const update = useAppUpdate()
  if (!update.version || update.status === "installing") return null

  const { status, version } = update
  const percent = Math.round(update.percent ?? 0)
  const isDownloading = status === "downloading"
  const isReady = status === "downloaded"

  const handleClick = async () => {
    if (isReady) {
      // Une saisie non enregistrée demande confirmation, comme pour tout changement d'écran.
      requestNavigation(() => {
        void installUpdate().then((res) => {
          if (!res.success) toast.error(res.error)
        })
      })
      return
    }
    const size = formatUpdateSize(update.size)
    const notice = toast.info(`Téléchargement de la version ${version}${size ? ` (${size})` : ""}`, {
      description: "Vous pouvez continuer à travailler. Facturier redémarrera ensuite pour l'installer.",
      duration: 8000,
    })
    const res = await startUpdate()
    toast.dismiss(notice)
    if (!res.success) toast.error(res.error)
  }

  const label = isDownloading
    ? `Téléchargement ${percent}\u00a0%`
    : isReady
      ? "Redémarrer et installer"
      : status === "error"
        ? "Réessayer la mise à jour"
        : "Mettre à jour"

  const Icon = isDownloading ? Loader2 : isReady ? RotateCw : DownloadCloud

  return (
    <Button
      type="button"
      variant={onPhoto ? "white" : "default"}
      onClick={() => void handleClick()}
      disabled={isDownloading || status === "checking"}
      title={`Facturier ${version} est disponible`}
      className={cn("relative overflow-hidden disabled:opacity-100", className)}
    >
      {isDownloading && (
        <span
          aria-hidden="true"
          className={cn("absolute inset-y-0 left-0 transition-[width] duration-300", onPhoto ? "bg-royal/18" : "bg-white/20")}
          style={{ width: `${percent}%` }}
        />
      )}
      <Icon aria-hidden="true" className={cn("relative", isDownloading && "animate-spin")} />
      <span className="relative">{label}</span>
    </Button>
  )
}
