"use client"

/**
 * FullScreenDocumentViewer
 * ──────────────────────────────────────────────────────────────────────────
 * Expérience "Lecteur PDF" plein écran, posée sur <body> au même niveau (z-50) que les fenêtres du design system.
 * La dernière ouverte passe donc devant : à z-[100], « Envoyer au client » s'ouvrait derrière l'aperçu.
 *
 * Ce composant est AUTONOME pour l'export PDF :
 *  - Il lit #fsdv-print-container (clone caché en taille native 210×297mm)
 *  - Il construit le HTML complet via buildPrintHtml()
 *  - Il appelle window.electron.exportPDF() → moteur printToPDF natif Electron
 *  - Il affiche un état de chargement (isExporting) et des toasts de résultat
 *
 * Structure :
 *   ┌──────────────────────── Topbar (h-14) ─────────────────────────────────┐
 *   │ ← Fermer      Facture N° FAC-001/GAB/2026     [Imprimer] [↓ PDF]      │
 *   └────────────────────────────────────────────────────────────────────────┘
 *   ┌──────────────────── Zone de lecture (flex-1) ───────────────────────────┐
 *   │              ┌───────────────────┐                                      │
 *   │              │   <DocumentA4 />  │  ← Fit-to-Screen (ResizeObserver)   │
 *   │              └───────────────────┘                                      │
 *   └────────────────────────────────────────────────────────────────────────┘
 */

import * as React from "react"
import { createPortal } from "react-dom"
import { getErrorMessage } from "@/lib/utils/action-error"
import { X, Printer, Download, FileText, Loader2, ZoomIn, ZoomOut, Send } from "lucide-react"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import { Button } from "@workspace/ui/components/button"
import { DocumentA4 } from "@/components/document-a4"
import { printElement, buildPrintHtml } from "@/lib/electron-print"
import { buildDocumentPdfFilename, type PdfDocumentType } from "@/lib/utils/document-pdf"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { toast } from "sonner"
import type { DocumentA4Props } from "@/components/document-a4"

// ── Constantes A4 à 96 dpi ─────────────────────────────────────────────────
const A4_W = 794
const A4_H = 1118
const MARGIN = 32 // px de marge visuelle autour de la feuille

// ── Types ──────────────────────────────────────────────────────────────────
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

// ── Composant ──────────────────────────────────────────────────────────────
export function FullScreenDocumentViewer({
  onClose,
  title,
  defaultFilename,
  ...docProps
}: FullScreenDocumentViewerProps) {
  const [scale, setScale]             = React.useState(0.8)
  const [zoomLevel, setZoomLevel]     = React.useState(1)
  const [isPrinting, setIsPrinting]   = React.useState(false)
  const [isExporting, setIsExporting] = React.useState(false)
  const [shareModalOpen, setShareModalOpen] = React.useState(false)

  const viewerRef = React.useRef<HTMLDivElement>(null)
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

  // ── Fit-to-Screen : ResizeObserver sur la zone de lecture ───────────────
  React.useEffect(() => {
    const el = viewerRef.current
    if (!el) return

    function recalc() {
      const w = el!.clientWidth
      const h = el!.clientHeight
      const scaleX = (w - MARGIN * 2) / A4_W
      const scaleY = h > 0 ? (h - MARGIN * 2) / A4_H : scaleX
      setScale(Math.min(scaleX, scaleY, 1))
    }

    recalc()
    const ro = new ResizeObserver(recalc)
    ro.observe(el)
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
      toast.info("Export PDF natif non disponible — ouverture de l'impression navigateur.")
      window.print()
      return
    }

    setIsExporting(true)
    const toastId = toast.loading('Génération du PDF en cours...')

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
              ? `Fichier : ${result.filePath.split(/[\\/]/).pop()}`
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
  const displayTitle = title ?? `${typeLabel} N° ${displayDocumentNumber(docNumber)}`

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={displayTitle}
      className="fixed inset-0 z-50 w-screen h-screen bg-gray-200 flex flex-col"
    >

      {/* ── TOPBAR ─────────────────────────────────────────────────────── */}
      <div className="h-14 flex-none flex items-center justify-between px-4 bg-white border-b border-gray-200 shadow-sm no-print">

        {/* Gauche : Bouton Fermer */}
        <Button
          variant="ghost"
          size="sm"
          autoFocus
          onClick={onClose}
          className="gap-2 text-slate-600 hover:text-slate-900 hover:bg-gray-100"
        >
          <X className="w-4 h-4" />
          <span className="hidden sm:inline">Fermer l'aperçu</span>
        </Button>

        {/* Centre : Nom du document + Contrôles Zoom */}
        <div className="flex items-center gap-6">
          <div className="hidden md:flex items-center gap-2 text-sm font-semibold text-slate-700 select-none truncate max-w-[200px] lg:max-w-[400px]">
            <FileText className="w-4 h-4 text-slate-400 shrink-0" />
            <span className="truncate">{displayTitle}</span>
          </div>

          <div className="flex items-center rounded border border-slate-200 bg-slate-50 p-0.5">
            <Button
              variant="ghost"
              size="icon"
              className="w-7 h-7 hover:bg-white text-slate-500 hover:text-slate-900"
              aria-label="Réduire l'aperçu"
              title="Réduire"
              disabled={zoomLevel <= 0.5}
              onClick={() => setZoomLevel(prev => Math.max(0.5, prev - 0.25))}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 hover:bg-white text-xs font-medium text-slate-500 hover:text-slate-900"
              onClick={() => setZoomLevel(1)}
              title="Ajuster à l'écran"
            >
              {Math.round(zoomLevel * 100)}%
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="w-7 h-7 hover:bg-white text-slate-500 hover:text-slate-900"
              aria-label="Agrandir l'aperçu"
              title="Agrandir"
              disabled={zoomLevel >= 3}
              onClick={() => setZoomLevel(prev => Math.min(3, prev + 0.25))}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Droite : Actions */}
        <div className="flex items-center gap-2">

          {/* Bouton Partager : ni brouillon ni document annulé, comme dans le menu des listes */}
          {canShare && (
            <Button
              variant="outline"
              size="sm"
              disabled={isPrinting || isExporting}
              onClick={() => setShareModalOpen(true)}
              className="gap-2 border-slate-200 text-slate-700 hover:bg-gray-50"
            >
              <Send className="w-4 h-4 text-primary" />
              <span className="hidden sm:inline">Envoyer au client</span>
            </Button>
          )}

          {/* Bouton Imprimer */}
          <Button
            variant="outline"
            size="sm"
            disabled={isPrinting || isExporting}
            onClick={handlePrint}
            className="gap-2 border-slate-200 text-slate-700 hover:bg-gray-50"
          >
            {isPrinting
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <Printer className="w-4 h-4" />
            }
            <span className="hidden sm:inline">
              {isPrinting ? 'Impression…' : 'Imprimer'}
            </span>
          </Button>

          {/* Bouton Télécharger PDF */}
          <Button
            size="sm"
            disabled={isExporting || isPrinting}
            onClick={handleExportPDF}
            className="gap-2 bg-primary hover:bg-primary/90 text-primary-foreground disabled:opacity-60"
          >
            {isExporting
              ? <Loader2 className="w-4 h-4 animate-spin" />
              : <Download className="w-4 h-4" />
            }
            <span className="hidden sm:inline">
              {isExporting ? 'Génération…' : 'Télécharger PDF'}
            </span>
          </Button>

        </div>
      </div>

      {/* ── ZONE DE LECTURE ─────────────────────────────── */}
      <div
        ref={viewerRef}
        className="flex-1 overflow-auto relative p-8 flex flex-col items-center"
      >
        {/* Conteneur layout qui prend la vraie taille après scale */}
        <div
          style={{
            width: `${A4_W * scale * zoomLevel}px`,
            minHeight: `${A4_H * scale * zoomLevel}px`,
            height: 'auto',
            flexShrink: 0,
            position: 'relative',
            paddingBottom: '48px',
          }}
        >
          {/* Feuille A4 scalée — affichage visuel (multi-pages fluides) */}
          <div
            style={{
              transform: `scale(${scale * zoomLevel})`,
              transformOrigin: 'top left',
              width: `${A4_W}px`,
              minWidth: `${A4_W}px`,
              minHeight: `${A4_H}px`,
              height: 'auto',
            }}
          >
            <DocumentA4 {...docProps} />
          </div>
        </div>

        {/*
          Clone caché en taille native 210×297mm (pas de scale).
          C'est CE clone que printElement() et handleExportPDF() capturent —
          il n'est jamais compressé par le viewer.
        */}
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
