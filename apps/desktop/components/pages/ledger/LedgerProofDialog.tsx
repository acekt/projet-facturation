"use client"

import * as React from "react"
import { Download, Loader2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@workspace/ui/components/dialog"
import { formatCurrency, formatDate } from "@/lib/utils"
import { cn } from "@/lib/utils"
import { cleanLedgerText, proofFileName } from "@/lib/utils/ledger"
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository"
import { useLedgerProof, type LedgerProof } from "./useLedgerProof"

export function DownloadProofLink({ entry, image }: { entry: LedgerEntry; image: string }) {
  return (
    <Button asChild variant="outline" size="sm" className="gap-2">
      <a href={image} download={proofFileName(entry, image)}>
        <Download className="w-4 h-4" /> Télécharger
      </a>
    </Button>
  )
}

export function ProofPreview({ proof, className, imageClassName }: { proof: LedgerProof; className?: string; imageClassName?: string }) {
  return (
    <div className={cn("rounded-lg border border-border bg-muted/30 p-2 flex items-center justify-center min-h-[96px] overflow-auto", className)}>
      {proof.state === "loading" && (
        <span role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" /> Chargement du justificatif…
        </span>
      )}
      {proof.state === "ready" && <img src={proof.image} alt="Justificatif de l'écriture" className={cn("w-auto object-contain rounded", imageClassName)} />}
      {(proof.state === "error" || proof.state === "none") && (
        <span role="alert" className="text-xs text-muted-foreground">Le justificatif n&apos;a pas pu être affiché.</span>
      )}
    </div>
  )
}

/** Justificatif en grand format. */
export function LedgerProofDialog({ entry, onOpenChange }: { entry: LedgerEntry | null; onOpenChange: (open: boolean) => void }) {
  const proof = useLedgerProof(entry)
  return (
    <Dialog open={entry !== null} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-foreground">Justificatif</DialogTitle>
          <DialogDescription>
            {entry ? `${cleanLedgerText(entry.reference) || entry.category}, ${formatCurrency(entry.amount)}, le ${formatDate(entry.date)}` : ""}
          </DialogDescription>
        </DialogHeader>
        <ProofPreview proof={proof} className="max-h-[65vh]" imageClassName="max-h-[60vh]" />
        {entry && proof.state === "ready" && (
          <div className="flex justify-end">
            <DownloadProofLink entry={entry} image={proof.image} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
