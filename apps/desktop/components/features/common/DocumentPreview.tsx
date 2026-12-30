"use client"

import * as React from "react"
import { Download, Loader2, Maximize2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { DocumentA4, type DocumentA4Props } from "@/components/document-a4"
import { PreviewPanel, type PreviewPanelProps } from "@/components/features/common/PreviewPanel"
import { cn } from "@/lib/utils"

/**
 * La vraie feuille A4 en miniature, à l'échelle `--feuille`. Décrite ailleurs par du texte : ni clavier ni lecteur d'écran.
 * `memo` : à côté d'un formulaire, elle ne se redessine pas à chaque frappe. `flat` : posée à plat, dans une vignette.
 * Pas de fond blanc au cadre : il laisserait un filet clair au bord d'un bandeau de couleur.
 */
export const DocumentSheet = React.memo(function DocumentSheet({
  data,
  type,
  settings,
  flat = false,
  className,
}: Pick<DocumentA4Props, "data" | "type" | "settings"> & { flat?: boolean; className?: string }) {
  return (
    <div aria-hidden="true" inert className={cn("relative h-[calc(1118px*var(--feuille))] w-[calc(794px*var(--feuille))] shrink-0", className)}>
      {!flat && <div className="absolute inset-x-0 top-2.5 h-full rotate-[3.2deg] rounded-[4px] bg-white/60 dark:bg-white/20" />}
      <div
        className={cn(
          "relative h-full overflow-hidden",
          !flat && "animate-in rounded-[3px] shadow-md duration-200 fade-in-0"
        )}
      >
        <div className="absolute top-0 left-0 w-[794px] origin-top-left [transform:scale(var(--feuille))]">
          <DocumentA4 data={data} type={type} settings={settings} thumbnail />
        </div>
      </div>
    </div>
  )
})

/** Bas de la scène : la feuille s'estompe, le bouton l'ouvre en grand. */
export function SheetExpand({ onExpand, disabled, title }: { onExpand: () => void; disabled?: boolean; title?: string }) {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[120px] bg-linear-to-t from-fond-feuille from-6% via-fond-feuille/72 via-46% to-fond-feuille/0" />
      <Button type="button" variant="outline" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full shadow-md" onClick={onExpand} disabled={disabled} title={title}>
        <Maximize2 className="size-4" />
        Voir en grand
      </Button>
    </>
  )
}

interface DocumentPreviewProps extends Pick<PreviewPanelProps, "label" | "title" | "note" | "primary"> {
  type: DocumentA4Props["type"]
  data: DocumentA4Props["data"]
  number: string
  amount: React.ReactNode
  amountLabel: string
  onExpand: () => void
  onDownload: () => void
  isDownloading: boolean
  /** Bouton « … » avec toutes les autres actions permises. */
  menu: React.ReactNode
}

/** Aperçu d'une liste de documents : la vraie feuille, telle qu'elle sera imprimée, puis ce qu'il y a à faire. */
export const DocumentPreview = React.forwardRef<HTMLElement, DocumentPreviewProps>(function DocumentPreview(
  { type, data, number, onExpand, onDownload, isDownloading, menu, ...panel },
  ref
) {
  return (
    <PreviewPanel
      ref={ref}
      {...panel}
      subtitle={number}
      stageClassName="no-print bg-fond-feuille bg-none pt-6"
      stage={
        <>
          <DocumentSheet key={(data as { id?: string } | null)?.id} data={data} type={type} />
          <SheetExpand onExpand={onExpand} />
        </>
      }
      actions={
        <>
          <Button type="button" variant="outline" size="icon" title="Télécharger le PDF" disabled={isDownloading} onClick={onDownload}>
            {isDownloading ? <Loader2 className="animate-spin" /> : <Download />}
            <span className="sr-only">Télécharger le PDF</span>
          </Button>
          {menu}
        </>
      }
    />
  )
})
