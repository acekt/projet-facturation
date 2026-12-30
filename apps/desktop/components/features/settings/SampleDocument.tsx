"use client"

import * as React from "react"
import { FileText, Maximize2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent } from "@workspace/ui/components/dialog"
import { IconTile } from "@workspace/ui/components/icon-tile"
import { DialogHead } from "@/components/features/common/DetailsDialog"
import { DocumentSheet } from "@/components/features/common/DocumentPreview"
import { cleanPrefix, previewDocumentNumber } from "@/components/features/settings/NumberingPreview"
import type { Settings } from "@/lib/store"
import { cn, getLocalTodayIso } from "@/lib/utils"
import { buildSampleInvoice } from "@/lib/utils/sample-document"

/**
 * « Sur vos documents » : la vraie feuille A4, avec les réglages affichés à l'écran même s'ils ne sont pas encore
 * enregistrés, et une facture d'exemple. Commune aux paramètres et à l'installation.
 */
export function SampleDocument({ settings, nextInvoice, className }: { settings: Settings; nextInvoice?: string | null; className?: string }) {
  const [open, setOpen] = React.useState(false)
  // La feuille se redessine après la frappe : elle ne ralentit pas la saisie.
  const shown = React.useDeferredValue(settings)
  const sample = React.useMemo(
    () => buildSampleInvoice(shown, previewDocumentNumber(cleanPrefix(shown.invoicePrefix, "FAC"), shown.companyCode, nextInvoice), getLocalTodayIso()),
    [shown, nextInvoice]
  )

  return (
    <aside
      aria-label="Aperçu sur vos documents"
      className={cn(
        "on-photo no-print flex flex-col items-center gap-4 rounded-3xl bg-[radial-gradient(90%_80%_at_50%_0%,#2f66ff_0%,#1546d6_46%,#0b2a8c_100%)] px-5 pt-4 pb-5",
        className
      )}
    >
      <h2 className="self-start text-base font-bold">Sur vos documents</h2>
      <DocumentSheet data={sample} type="facture" settings={shown} />
      <Button type="button" variant="white" className="relative z-10 mt-2 rounded-full" onClick={() => setOpen(true)}>
        <Maximize2 className="size-4" />
        Voir en grand
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[94vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[880px]">
          <DialogHead
            media={<IconTile icon={FileText} className="size-11 rounded-[14px]" />}
            title="Exemple de facture"
            description="Avec les réglages affichés à l'écran, même s'ils ne sont pas encore enregistrés."
          />
          <div tabIndex={0} role="region" aria-label="Facture d'exemple" className="flex min-h-0 flex-1 justify-center overflow-auto overscroll-contain bg-surface-sunken px-6 py-6 [--feuille:1] focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring">
            <DocumentSheet data={sample} type="facture" settings={shown} />
          </div>
        </DialogContent>
      </Dialog>
    </aside>
  )
}
