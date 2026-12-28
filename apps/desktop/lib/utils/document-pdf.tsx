"use client"

import { useStore, type CreditNote, type Invoice, type Quote, type Settings } from "@/lib/store"
import { toast } from "sonner"
import { stripTechnicalSuffix } from "@/lib/utils/document-number"
import { buildPrintableView } from "@/lib/utils/printable-document"

export type PdfDocumentType = "facture" | "devis" | "avoir"

const PREFIX: Record<PdfDocumentType, string> = { facture: "FACTURE", devis: "DEVIS", avoir: "AVOIR" }

/**
 * Nom de fichier d'un document : « FACTURE_FAC-012-GAB-2026.pdf ». Un seul format pour le téléchargement, l'aperçu
 * et le partage. Le suffixe technique ajouté par la synchronisation (« -A1B2 ») et les « / » sont retirés.
 */
export function buildDocumentPdfFilename(type: PdfDocumentType, number: string | null | undefined): string {
  const cleaned = (stripTechnicalSuffix(number) || "document")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "_")
  return `${PREFIX[type]}_${cleaned}.pdf`
}

/** Génère le PDF dans la page et lance le téléchargement (hors Electron, qui passe par l'aperçu A4). */
export async function downloadDocumentPdf(params: {
  type: PdfDocumentType
  document: Invoice | Quote | CreditNote
  settings: Settings
}): Promise<boolean> {
  const toastId = toast.loading("Génération du PDF...")
  try {
    const { pdf } = await import("@react-pdf/renderer")
    const { PDFDocument } = await import("@/components/pdf-document")
    const { clients, invoices, creditNotes } = useStore.getState()
    const view = buildPrintableView(params.document, params.type, { settings: params.settings, clients, invoices, creditNotes })
    const blob = await pdf(
      <PDFDocument
        document={params.document as never}
        type={params.type}
        settings={params.settings}
        view={view}
      />
    ).toBlob()
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = buildDocumentPdfFilename(params.type, params.document.number)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    toast.success("PDF téléchargé", { id: toastId })
    return true
  } catch (error) {
    console.error("[downloadDocumentPdf]", error)
    toast.error("Le PDF n'a pas pu être généré.", { id: toastId })
    return false
  }
}
