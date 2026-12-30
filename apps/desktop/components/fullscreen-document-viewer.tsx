"use client"

/**
 * Document en plein écran, posé sur <body> au même niveau (z-50) que les fenêtres : la dernière ouverte passe devant.
 * Le PDF et l'impression partent du clone caché `#fsdv-print-container`, à la taille réelle de la feuille : le zoom de
 * l'aperçu ne les change jamais.
 */

import * as React from "react"
import { createPortal } from "react-dom"
import { useTheme } from "next-themes"
import { getErrorMessage } from "@/lib/utils/action-error"
import { ArrowLeft, Download, Loader2, Printer, Send, ZoomIn, ZoomOut } from "lucide-react"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import { Button } from "@workspace/ui/components/button"
import { DocumentA4 } from "@/components/document-a4"
import { printElement, buildPrintHtml } from "@/lib/electron-print"
import { useWindowControls } from "@/lib/hooks/useWindowControls"
import { buildDocumentPdfFilename, type PdfDocumentType } from "@/lib/utils/document-pdf"
import { documentTitle } from "@/lib/utils/document-number"
import { toast } from "sonner"
import type { DocumentA4Props } from "@/components/document-a4"

// A4 à 96 dpi, et la marge laissée autour de la feuille.
const A4_W = 794
const A4_H = 1118
const MARGIN = 28

export interface FullScreenDocumentViewerProps extends DocumentA4Props {
  /** Appelé quand l'utilisateur ferme le viewer */
  onClose: () => void
  /** Titre affiché dans la topbar (ex: "Facture N° FAC-001/GAB/2026") */
  title?: string
  /**
   * Nom de fichier suggéré pour l'export PDF (ex: "FACTURE_001.pdf").
   * Si omis, construit automatiquement depuis type + numéro du document.
   */
  defaultFilename?: string
}

export function FullScreenDocumentViewer({
  onClose,
  title,
  defaultFilename,
  ...docProps
}: FullScreenDocumentViewerProps) {
  const [scale, setScale]             = React.useState(0.8)
  const [sheetHeight, setSheetHeight] = React.useState(A4_H)
  const [zoomLevel, setZoomLevel]     = React.useState(1)
  const [isPrinting, setIsPrinting]   = React.useState(false)
  const [isExporting, setIsExporting] = React.useState(false)
  const [shareModalOpen, setShareModalOpen] = React.useState(false)

  const rootRef = React.useRef<HTMLDivElement>(null)
  const viewerRef = React.useRef<HTMLDivElement>(null)
  const sheetRef = React.useRef<HTMLDivElement>(null)
  // Bouton qui a ouvert l'aperçu : il reprend le curseur à la fermeture.
  const openerRef = React.useRef<Element | null>(null)
  if (openerRef.current === null) openerRef.current = document.activeElement
  const { resolvedTheme } = useTheme()
  useWindowControls(resolvedTheme === "dark" ? "light" : "dark")
  const docNumber = (docProps.data as { number?: string } | null | undefined)?.number

  const docStatus = String((docProps.data as { status?: string } | null | undefined)?.status ?? "").toUpperCase()
  const canShare = !["DRAFT", "BROUILLON", "CANCELLED", "ANNULEE", "ANNULE"].includes(docStatus)

  // ── Fermeture par Échap ─────────────────────────────────────────────────
  React.useEffect(() => {
    // Échap ferme d'abord la fenêtre de partage ouverte par-dessus, pas l'aperçu en même temps.
    if (shareModalOpen) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, shareModalOpen])

  // ── Clavier : le curseur reste dans l'aperçu, puis retrouve sa place ─────
  React.useEffect(() => {
    if (shareModalOpen) return
    const keepInside = (event: FocusEvent) => {
      const target = event.target as Element
      // Une fenêtre garde déjà le curseur chez elle : les deux se le renverraient sans fin.
      if (rootRef.current?.contains(target) || target.closest('[role="dialog"], [role="alertdialog"]')) return
      // Le menu qui a ouvert l'aperçu rend le curseur à son bouton en se fermant : c'est là qu'il faudra revenir.
      if (!openerRef.current?.isConnected) openerRef.current = target
      rootRef.current?.querySelector("button")?.focus()
    }
    document.addEventListener("focusin", keepInside)
    return () => document.removeEventListener("focusin", keepInside)
  }, [shareModalOpen])
  React.useEffect(() => {
    const root = rootRef.current
    return () => {
      const opener = openerRef.current
      // `root` encore en place : React rejoue l'effet en développement, l'aperçu n'est pas fermé.
      if (!root?.isConnected && opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])

  // Tabulation en boucle : passée derrière l'aperçu, elle ouvrait la bulle d'un bouton caché, qui retenait Échap.
  const loopTab = (event: React.KeyboardEvent) => {
    if (event.key !== "Tab") return
    const stops = [...(rootRef.current?.querySelectorAll<HTMLElement>("header button:not(:disabled), [data-lecture]") ?? [])]
    if (document.activeElement !== (event.shiftKey ? stops[0] : stops.at(-1))) return
    event.preventDefault()
    ;(event.shiftKey ? stops.at(-1) : stops[0])?.focus()
  }

  // ── Fit-to-Screen : ResizeObserver sur la zone de lecture et la feuille ──
  React.useEffect(() => {
    const el = viewerRef.current
    const sheet = sheetRef.current
    if (!el || !sheet) return

    function recalc() {
      const w = el!.clientWidth
      const h = el!.clientHeight
      const scaleX = (w - MARGIN * 2) / A4_W
      const scaleY = h > 0 ? (h - MARGIN * 2) / A4_H : scaleX
      setScale(Math.max(0.1, Math.min(scaleX, scaleY, 1)))
      // Hauteur avant réduction : une page, ou davantage pour un document long.
      setSheetHeight(Math.max(A4_H, sheet!.offsetHeight))
    }

    recalc()
    const ro = new ResizeObserver(recalc)
    ro.observe(el)
    ro.observe(sheet)
    return () => ro.disconnect()
  }, [])

  // ── Handler : Impression native ─────────────────────────────────────────
  const handlePrint = async () => {
    setIsPrinting(true)
    try {
      await printElement('fsdv-print-container')
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase()
      if (!msg.includes('cancel') && !msg.includes('annul')) {
        console.error('[FullScreenViewer] Print error:', err)
        toast.error("Erreur lors du lancement de l'impression")
      }
    } finally {
      setIsPrinting(false)
    }
  }

  // ── Handler : Export PDF natif (moteur Electron printToPDF) ────────────
  const handleExportPDF = async () => {
    if (isExporting) return // Protection double-clic

    const container = document.getElementById('fsdv-print-container')
    const element   = container?.querySelector<HTMLElement>('#printable-a4-document')
                      ?? document.getElementById('printable-a4-document')

    if (!element) {
      toast.error("L'aperçu du document n'est pas prêt. Fermez-le puis rouvrez-le.")
      return
    }

    if (!window.electron?.exportPDF) {
      toast.info("L'export direct n'est possible que dans l'application. L'impression du navigateur s'ouvre.")
      window.print()
      return
    }

    setIsExporting(true)
    const toastId = toast.loading('Génération du PDF…')

    try {
      const contentHtml = element.outerHTML
      const htmlDoc = buildPrintHtml(contentHtml, /* includePrintScript */ false)

      const filename = defaultFilename ?? buildDocumentPdfFilename(docProps.type as PdfDocumentType, docNumber)

      try {
        const result = await window.electron.exportPDF(htmlDoc, filename)

        if (result.saved) {
          toast.success('PDF enregistré', {
            id: toastId,
            description: result.filePath
              ? `Fichier\u00a0: ${result.filePath.split(/[\\/]/).pop()}`
              : undefined,
            duration: 4000,
          })
        } else {
          toast.dismiss(toastId)
        }
      } catch (err: unknown) {
        console.error('[FullScreenViewer] IPC exportPDF error:', err)
        toast.error("Le PDF n'a pas pu être enregistré.", { id: toastId, description: getErrorMessage(err, 'Erreur inconnue') })
      }

    } catch (err) {
      console.error('[FullScreenViewer] General Export PDF error:', err)
      toast.error("Erreur lors de la génération du PDF", {
        id: toastId,
        description: err instanceof Error ? err.message : 'Erreur inconnue',
      })
    } finally {
      setIsExporting(false)
    }
  }

  // ── Titre affiché dans la topbar ─────────────────────────────────────────
  const typeLabel = docProps.type === 'facture' ? 'Facture' : docProps.type === 'devis' ? 'Devis' : 'Avoir'
  const displayTitle = title ?? documentTitle(typeLabel, docNumber)

  const isBusy = isPrinting || isExporting

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      onKeyDown={loopTab}
      className="fixed inset-0 z-50 flex flex-col bg-fond-feuille text-foreground"
    >
      {/* La barre déplace la fenêtre, sauf sur ses boutons ; elle s'arrête avant ceux de Windows. */}
      <header className="no-print flex shrink-0 items-center gap-2.5 py-3.5 pr-(--page-fenetre,var(--page)) pl-(--page) [-webkit-app-region:drag]">
        <Button variant="outline" autoFocus onClick={onClose} title="Fermer l'aperçu (Échap)">
          <ArrowLeft aria-hidden="true" />
          <span className="max-lg:sr-only">Fermer l'aperçu</span>
        </Button>
        <p className="min-w-0 flex-1 truncate px-1.5 text-base font-bold">{displayTitle}</p>

        <div role="group" aria-label="Taille de l'aperçu" className="flex shrink-0 items-center rounded-lg border bg-card p-[3px] shadow-xs">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Réduire l'aperçu"
            title="Réduire"
            disabled={zoomLevel <= 0.5}
            onClick={() => setZoomLevel(prev => Math.max(0.5, prev - 0.25))}
          >
            <ZoomOut />
          </Button>
          <Button variant="ghost" size="sm" className="w-[62px] px-0 tabular-nums" onClick={() => setZoomLevel(1)} title="Ajuster à l'écran">
            {Math.round(zoomLevel * 100)}&nbsp;%
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Agrandir l'aperçu"
            title="Agrandir"
            disabled={zoomLevel >= 3}
            onClick={() => setZoomLevel(prev => Math.min(3, prev + 0.25))}
          >
            <ZoomIn />
          </Button>
        </div>

        {/* Ni brouillon ni document annulé, comme dans le menu des listes. */}
        {canShare && (
          <Button variant="outline" disabled={isBusy} onClick={() => setShareModalOpen(true)} title="Envoyer au client">
            <Send aria-hidden="true" />
            <span className="max-lg:sr-only">Envoyer au client</span>
          </Button>
        )}
        <Button variant="outline" disabled={isBusy} onClick={handlePrint} title="Imprimer">
          {isPrinting ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Printer aria-hidden="true" />}
          <span className="max-lg:sr-only">{isPrinting ? "Impression…" : "Imprimer"}</span>
        </Button>
        <Button disabled={isBusy} onClick={handleExportPDF} title="Télécharger PDF">
          {isExporting ? <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : <Download aria-hidden="true" />}
          <span className="max-md:sr-only">{isExporting ? "Génération…" : "Télécharger PDF"}</span>
        </Button>
      </header>

      <div
        ref={viewerRef}
        data-lecture=""
        role="region"
        aria-label="Feuille"
        tabIndex={0}
        className="relative min-h-0 flex-1 overflow-auto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring"
      >
        {/* Prend exactement la place de la feuille mise à l'échelle : sans hauteur fixe, celle de la feuille non réduite restait
            réservée, et le vide défilait. Le cadre n'a pas de fond : un peu plus large que la feuille, il laisserait un filet
            blanc au bord d'un bandeau de couleur. */}
        <div
          className="mx-auto"
          style={{ width: `${A4_W * scale * zoomLevel}px`, height: `${sheetHeight * scale * zoomLevel}px`, marginBlock: `${MARGIN / 4}px ${MARGIN}px` }}
        >
          <div
            ref={sheetRef}
            className="overflow-hidden rounded-[3px] shadow-md"
            style={{ transform: `scale(${scale * zoomLevel})`, transformOrigin: "top left", width: `${A4_W}px`, minHeight: `${A4_H}px` }}
          >
            <DocumentA4 {...docProps} />
          </div>
        </div>

        <div id="fsdv-print-container" className="hidden" aria-hidden="true">
          <DocumentA4 {...docProps} />
        </div>
      </div>

      {docProps.data && (
        <ShareDocumentModal
          open={shareModalOpen}
          onOpenChange={setShareModalOpen}
          document={docProps.data as any}
          type={
            docProps.type === 'facture'
              ? 'invoice'
              : docProps.type === 'devis'
              ? 'quote'
              : 'credit_note'
          }
        />
      )}

    </div>,
    document.body
  )
}
