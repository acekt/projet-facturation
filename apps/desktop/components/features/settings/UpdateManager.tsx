"use client"

import * as React from "react"
import { CircleCheck, DownloadCloud, Loader2, RefreshCw, RotateCw, Sparkles } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { Illustration } from "@workspace/ui/components/illustration"
import { SectionCard } from "@/components/features/common/SectionCard"
import { formatUpdateSize, installUpdate, startUpdate, useAppUpdate, useAppVersion } from "@/lib/app-update"
import { requestNavigation } from "@/lib/navigation-guard"
import { getErrorMessage } from "@/lib/utils/action-error"

const PANEL =
  "relative overflow-hidden rounded-3xl bg-[radial-gradient(70%_130%_at_88%_10%,#ffe7a6_0%,rgba(255,231,166,0)_70%),linear-gradient(120deg,#fff4d6,#ffe1a0)] px-8 py-7 text-[#071437] [--ring:#1450f5] @min-[720px]/section:min-h-[230px] @min-[720px]/section:pr-[236px]"
const NAVY_BUTTON = "bg-[#071437] text-white shadow-none hover:bg-[#10245c]"

/**
 * Mises à jour de Facturier (ADR-0107) : le même état que le bouton de la barre du haut. Rien ne se télécharge sans
 * l'accord de l'utilisateur ; une sauvegarde est faite avant l'installation.
 */
export function UpdateManager() {
  const update = useAppUpdate()
  const installedVersion = useAppVersion()
  const [isUnsupported, setIsUnsupported] = React.useState(false)
  const [localError, setLocalError] = React.useState<string | null>(null)
  const [isStarting, setIsStarting] = React.useState(false)

  const { version, status } = update
  const error = localError ?? (status === "error" ? (update.error ?? "Le serveur de mises à jour ne répond pas.") : null)
  const percent = Math.round(update.percent ?? 0)
  const size = formatUpdateSize(update.size)

  const handleCheck = async () => {
    // Hors de l'application installée (navigateur, mode développement), aucune vérification n'a lieu (audit 24/12, D11).
    if (!window.electron?.updater) {
      setIsUnsupported(true)
      return
    }
    setLocalError(null)
    try {
      const res = await window.electron.updater.check()
      if (res.isDev) setIsUnsupported(true)
      else if (!res.success) setLocalError(res.error || "La vérification a échoué.")
    } catch (e: unknown) {
      setLocalError(getErrorMessage(e, "La vérification a échoué."))
    }
  }

  const run = async (action: () => Promise<{ success: boolean; error?: string }>) => {
    setLocalError(null)
    setIsStarting(true)
    const res = await action()
    setIsStarting(false)
    if (!res.success) setLocalError(res.error || "La mise à jour n'a pas pu être lancée.")
  }

  if (version && status !== "installing") {
    const isDownloading = status === "downloading"
    const isReady = status === "downloaded"
    return (
      <>
        <section aria-label="Mise à jour" className={PANEL}>
          <Illustration
            name="bouclier"
            className="absolute top-1/2 right-10 hidden h-[196px] w-auto -translate-y-1/2 drop-shadow-[0_18px_20px_rgba(92,56,0,.3)] @min-[720px]/section:block"
          />
          <h2 className="text-2xl font-bold tracking-[-0.022em] text-balance">
            {isDownloading ? `Téléchargement de la version ${version}` : isReady ? `La version ${version} est prête` : `La version ${version} est disponible`}
          </h2>
          <p className="max-w-[54ch] pt-1.5 text-pretty">
            {isReady
              ? "Une sauvegarde est faite d'abord. Facturier redémarre ensuite tout seul, et vos données restent sur cet ordinateur."
              : `${size ? `${size} à télécharger. ` : ""}Vous pouvez continuer à travailler. Une sauvegarde est faite avant l'installation, et vos données restent sur cet ordinateur.`}
          </p>
          {error && !isDownloading && (
            <p role="alert" className="mt-3 rounded-xl bg-white/70 px-4 py-2.5 text-sm font-medium text-[#af2128]">
              {error}
            </p>
          )}
          {isDownloading ? (
            <div className="flex items-center gap-3 pt-5">
              <div role="progressbar" aria-label="Téléchargement" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} className="h-2.5 max-w-[320px] flex-1 overflow-hidden rounded-full bg-[#071437]/15">
                <div className="h-full rounded-full bg-[#071437] transition-[width] duration-300" style={{ width: `${percent}%` }} />
              </div>
              <span className="font-bold tabular-nums">{percent}&nbsp;%</span>
            </div>
          ) : (
            <Button
              size="lg"
              className={`mt-5 ${NAVY_BUTTON}`}
              disabled={isStarting || status === "checking"}
              // Une saisie non enregistrée demande confirmation, comme pour tout changement d'écran.
              onClick={() => (isReady ? requestNavigation(() => void run(installUpdate)) : void run(startUpdate))}
            >
              {isStarting ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : isReady ? <RotateCw aria-hidden="true" /> : <DownloadCloud aria-hidden="true" />}
              {isReady ? "Redémarrer et installer" : error ? "Réessayer" : "Mettre à jour"}
            </Button>
          )}
        </section>
        <ReleaseNotes notes={update.releaseNotes} />
      </>
    )
  }

  const isChecking = status === "checking"
  const isUpToDate = status === "not-available" && !error
  return (
    <SectionCard
      title={isUpToDate ? "Facturier est à jour" : installedVersion ? `Version ${installedVersion} installée` : "Mises à jour"}
      hint="Vérifiées au démarrage, puis toutes les six heures. Rien ne se télécharge sans votre accord."
      action={
        <Button variant="soft" onClick={() => void handleCheck()} disabled={isChecking}>
          <RefreshCw aria-hidden="true" className={isChecking ? "animate-spin motion-reduce:animate-none" : undefined} />
          {isChecking ? "Recherche…" : "Rechercher une mise à jour"}
        </Button>
      }
    >
      <div aria-live="polite" className="text-sm">
        {isUnsupported ? (
          <p className="pt-2 text-muted-foreground">Recherche impossible ici&nbsp;: elle ne se fait que dans l&apos;application Facturier installée.</p>
        ) : error ? (
          <p className="pt-2 font-medium text-destructive">{error}</p>
        ) : isUpToDate ? (
          <p className="flex items-center gap-2 pt-2 font-medium text-turquoise-ink">
            <CircleCheck aria-hidden="true" className="size-[18px]" />
            Vous avez la version la plus récente{installedVersion ? ` (${installedVersion})` : ""}.
          </p>
        ) : null}
      </div>
    </SectionCard>
  )
}

/** Notes de la nouvelle version : une ligne par changement, les puces du texte d'origine en moins. */
function ReleaseNotes({ notes }: { notes?: string | null }) {
  const lines = (notes ?? "").split("\n").map((line) => line.replace(/^[\s*•\-–]+/, "").trim()).filter(Boolean)
  if (lines.length === 0) return null
  return (
    <SectionCard title="Ce qui change">
      <ul className="divide-y divide-border">
        {lines.map((line, index) => (
          <li key={index} className="flex items-center gap-3 py-2.5 text-sm">
            <IconBubble icon={Sparkles} tone="violet" />
            <span className="min-w-0 text-pretty">{line}</span>
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
