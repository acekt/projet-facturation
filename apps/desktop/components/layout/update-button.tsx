"use client"

import * as React from "react"
import { DownloadCloud, Loader2, RotateCw } from "lucide-react"
import { toast } from "sonner"
import { formatUpdateSize, installUpdate, startUpdate, useAppUpdate } from "@/lib/app-update"
import { requestNavigation } from "@/lib/navigation-guard"
import { cn } from "@/lib/utils"

/**
 * Bouton « Mettre à jour » (ADR-0107), visible dès qu'une version plus récente existe, sur l'écran de connexion comme
 * dans l'application. Un seul clic suffit : téléchargement, puis redémarrage et installation.
 */
export function UpdateButton({ className }: { className?: string }) {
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
    ? `Téléchargement ${percent} %`
    : isReady
      ? "Redémarrer et installer"
      : status === "error"
        ? "Réessayer la mise à jour"
        : "Mettre à jour"

  const Icon = isDownloading ? Loader2 : isReady ? RotateCw : DownloadCloud

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      disabled={isDownloading || status === "checking"}
      title={`Facturier ${version} est disponible`}
      className={cn(
        "relative inline-flex shrink-0 items-center gap-2 overflow-hidden whitespace-nowrap rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-sm transition-colors tabular-nums",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
        isDownloading ? "cursor-default" : "cursor-pointer hover:bg-primary/90",
        className
      )}
    >
      {isDownloading && (
        <span
          aria-hidden="true"
          className="absolute inset-y-0 left-0 bg-white/20 transition-[width] duration-300"
          style={{ width: `${percent}%` }}
        />
      )}
      <Icon aria-hidden="true" className={cn("relative h-4 w-4 shrink-0", isDownloading && "animate-spin")} />
      <span className="relative">{label}</span>
    </button>
  )
}
