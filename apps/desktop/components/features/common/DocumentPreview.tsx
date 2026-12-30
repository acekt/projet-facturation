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
      {!flat && <div className="absolute inset-x-0 top-2.5 h-full rotate-[3.2deg] rounded-[4px] bg-[#dce7ff] opacity-50" />}
      <div
        className={cn(
          "relative h-full overflow-hidden bg-white",
          !flat && "animate-in rounded-[3px] shadow-[0_2px_4px_rgba(3,10,40,.25),0_30px_50px_-14px_rgba(3,10,40,.75)] duration-200 fade-in-0"
        )}
      >
        <div className="absolute top-0 left-0 w-[794px] origin-top-left [transform:scale(var(--feuille))]">
          <DocumentA4 data={data} type={type} settings={settings} thumbnail />
        </div>
      </div>
    </div>
  )
})

/** Bas de la scène : la feuille se fond dans le bleu, le bouton l'ouvre en grand. */
export function SheetExpand({ onExpand, disabled, title }: { onExpand: () => void; disabled?: boolean; title?: string }) {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-[120px] bg-[linear-gradient(0deg,#0b2a8c_6%,rgba(11,42,140,.72)_46%,rgba(11,42,140,0))]" />
      <Button type="button" variant="white" className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full" onClick={onExpand} disabled={disabled} title={title}>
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
      stageClassName="no-print pt-6"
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
