"use client"

import * as React from "react"
import { FileText, Maximize2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent } from "@workspace/ui/components/dialog"
import { IconTile } from "@workspace/ui/components/icon-tile"
import { DialogHead } from "@/components/features/common/DetailsDialog"
import { DocumentSheet } from "@/components/features/common/DocumentPreview"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { previewDocumentNumbers, type NextNumbers } from "@/components/features/settings/NumberingPreview"
import type { Settings } from "@/lib/store"
import { cn, getLocalTodayIso } from "@/lib/utils"
import { documentModel } from "@/lib/utils/document-model"
import type { PrintableType } from "@/lib/utils/printable-document"
import { buildSampleDocument } from "@/lib/utils/sample-document"

const TYPES: ReadonlyArray<{ value: PrintableType; label: string }> = [
  { value: "facture", label: "Facture" },
  { value: "devis", label: "Devis" },
  { value: "avoir", label: "Avoir" },
]

const TITLES: Record<PrintableType, string> = {
  facture: "Exemple de facture",
  devis: "Exemple de devis",
  avoir: "Exemple d'avoir",
}

/**
 * À côté des réglages, la vraie feuille A4 d'un document d'exemple : elle suit la saisie, même pas encore enregistrée.
 */
export function SampleDocument({ settings, nextNumbers, className }: { settings: Settings; nextNumbers?: NextNumbers | null; className?: string }) {
  const [open, setOpen] = React.useState(false)
  const [type, setType] = React.useState<PrintableType>("facture")
  // La feuille se redessine après la frappe : elle ne ralentit pas la saisie.
  const shown = React.useDeferredValue(settings)
  const sample = React.useMemo(
    () => buildSampleDocument(type, shown, previewDocumentNumbers(shown, nextNumbers), getLocalTodayIso()),
    [type, shown, nextNumbers]
  )
  // Une feuille neuve par type et par modèle : elle apparaît en fondu au lieu de changer d'un coup.
  const sheet = <DocumentSheet key={`${type}-${documentModel(shown.documentModel).id}`} data={sample} type={type} settings={shown} />

  return (
    <aside
      aria-label="Aperçu sur vos documents"
      className={cn(
        "on-photo no-print flex flex-col items-center gap-5 rounded-3xl bg-[radial-gradient(90%_80%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)] p-5",
        className
      )}
    >
      <SegmentedControl label="Document affiché" className="w-full *:flex-1" options={TYPES} value={type} onChange={setType} />
      {sheet}
      <Button type="button" variant="white" className="relative z-10 rounded-full" onClick={() => setOpen(true)}>
        <Maximize2 className="size-4" />
        Voir en grand
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[880px]">
          <DialogHead
            media={<IconTile icon={FileText} className="size-11 rounded-[14px]" />}
            title={TITLES[type]}
            description="Avec les réglages affichés à l'écran, même s'ils ne sont pas encore enregistrés."
          />
          <div tabIndex={0} role="region" aria-label={TITLES[type]} className="flex min-h-0 flex-1 justify-center overflow-auto overscroll-contain bg-surface-sunken px-6 py-6 [--feuille:1] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring">
            {sheet}
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  )
}
