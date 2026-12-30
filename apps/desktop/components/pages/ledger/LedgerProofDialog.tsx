"use client"

import * as React from "react"
import { Download, Loader2, Paperclip } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { DetailsDialog } from "@/components/features/common/DetailsDialog"
import { cn, formatCurrency, formatDate } from "@/lib/utils"
import { cleanLedgerText, proofFileName } from "@/lib/utils/ledger"
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository"
import { useLedgerProof, type LedgerProof } from "./useLedgerProof"

export function DownloadProofLink({ entry, image, size = "sm" }: { entry: LedgerEntry; image: string; size?: React.ComponentProps<typeof Button>["size"] }) {
  return (
    <Button asChild variant="outline" size={size}>
      <a href={image} download={proofFileName(entry, image)}>
        <Download /> Télécharger
      </a>
    </Button>
  )
}

export function ProofPreview({ proof, className, imageClassName }: { proof: LedgerProof; className?: string; imageClassName?: string }) {
  return (
    <div className={cn("flex min-h-[96px] items-center justify-center overflow-auto rounded-xl bg-surface-sunken p-2", className)}>
      {proof.state === "loading" && (
        <span role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" /> Lecture du justificatif…
        </span>
      )}
      {proof.state === "ready" && <img src={proof.image} alt="Justificatif de l'écriture" className={cn("w-auto rounded-lg object-contain", imageClassName)} />}
      {(proof.state === "error" || proof.state === "none") && (
        <span role="alert" className="text-sm text-muted-foreground">Le justificatif n&apos;a pas pu être affiché.</span>
      )}
    </div>
  )
}

/** Justificatif en grand format. */
export function LedgerProofDialog({ entry, onOpenChange }: { entry: LedgerEntry | null; onOpenChange: (open: boolean) => void }) {
  const proof = useLedgerProof(entry)
  return (
    <DetailsDialog
      open={entry !== null}
      onOpenChange={onOpenChange}
      media={<IconBubble icon={Paperclip} className="size-12 [&_svg]:size-[22px]" />}
      title="Justificatif"
      description={entry ? `${cleanLedgerText(entry.reference) || entry.category}, ${formatCurrency(entry.amount)}, le ${formatDate(entry.date)}` : ""}
      footer={
        <>
          {entry && proof.state === "ready" && <DownloadProofLink entry={entry} image={proof.image} size="default" />}
          <Button onClick={() => onOpenChange(false)}>Fermer</Button>
        </>
      }
    >
      <ProofPreview proof={proof} imageClassName="max-h-[56vh]" />
    </DetailsDialog>
  )
}
