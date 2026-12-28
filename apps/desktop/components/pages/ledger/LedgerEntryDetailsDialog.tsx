"use client";

import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Lock, Trash2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { cn, formatCurrency, formatDate } from "@/lib/utils";
import { formatTimestamp } from "@/lib/utils/date-time";
import { cleanLedgerText, isLinkedLedgerEntry } from "@/lib/utils/ledger";
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository";
import { DownloadProofLink, ProofPreview } from "./LedgerProofDialog";
import { useLedgerProof } from "./useLedgerProof";

interface LedgerEntryDetailsDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  entry: LedgerEntry | null;
  /** Absent si la personne n'a pas le droit de supprimer cette écriture. */
  onDeleteRequest?: (entry: LedgerEntry) => void;
}

export function LedgerEntryDetailsDialog({ isOpen, onOpenChange, entry, onDeleteRequest }: LedgerEntryDetailsDialogProps) {
  const proof = useLedgerProof(isOpen ? entry : null);
  if (!entry) return null;

  const isIncome = entry.type === "IN";
  const Icon = isIncome ? ArrowDownRight : ArrowUpRight;
  const isLinked = isLinkedLedgerEntry(entry);
  const rows: Array<[label: string, value: React.ReactNode]> = [
    ["Date", formatDate(entry.date) || "—"],
    ["Catégorie", entry.category || "—"],
    [isIncome ? "Payé par" : "Dépense faite par", entry.counterparty || "—"],
    ["Mode de règlement", entry.paymentMethod || "—"],
    ["Référence", <span key="ref" className="font-mono text-xs">{cleanLedgerText(entry.reference) || "—"}</span>],
    ["Saisie par", `${entry.createdByName || "Utilisateur inconnu"}${entry.createdAt ? `, le ${formatTimestamp(entry.createdAt)}` : ""}`],
  ];

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-lg max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-foreground">{isIncome ? "Recette" : "Dépense"}</DialogTitle>
          <DialogDescription>{cleanLedgerText(entry.description) || "Sans libellé"}</DialogDescription>
        </DialogHeader>

        <div className="-mx-6 px-6 flex-1 min-h-0 overflow-y-auto space-y-4 text-sm">
          <div className="p-4 rounded-xl bg-secondary/40 border border-border/60 flex items-center justify-between gap-3">
            <span
              className={cn(
                "flex items-center gap-2 text-2xl font-bold tabular-nums",
                isIncome ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"
              )}
            >
              <Icon className="w-5 h-5 shrink-0" aria-hidden="true" />
              {isIncome ? "+" : "−"}{formatCurrency(entry.amount)}
            </span>
            <StatusBadge variant={isIncome ? "success" : "danger"} label={isIncome ? "Entrée" : "Sortie"} />
          </div>

          <dl className="divide-y divide-border/60">
            {rows.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 py-2">
                <dt className="text-muted-foreground shrink-0">{label}</dt>
                <dd className="font-medium text-foreground text-right break-words min-w-0">{value}</dd>
              </div>
            ))}
          </dl>

          {proof.state !== "none" && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="text-muted-foreground">Justificatif</span>
                {proof.state === "ready" && <DownloadProofLink entry={entry} image={proof.image} />}
              </div>
              <ProofPreview proof={proof} className="max-h-60" imageClassName="max-h-56" />
            </div>
          )}

          {isLinked && (
            <p className="flex items-start gap-2.5 p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs text-foreground">
              <Lock className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
              Cette écriture vient d&apos;une facture, d&apos;un règlement ou d&apos;un avoir. Pour la corriger, modifiez le document
              concerné : elle ne se supprime pas ici.
            </p>
          )}
        </div>

        <DialogFooter className={cn("pt-4 border-t border-border", !isLinked && onDeleteRequest && "sm:justify-between")}>
          {!isLinked && onDeleteRequest && (
            <Button
              variant="ghost"
              className="text-destructive hover:bg-destructive/10 hover:text-destructive gap-2 cursor-pointer"
              onClick={() => {
                onOpenChange(false);
                onDeleteRequest(entry);
              }}
            >
              <Trash2 className="w-4 h-4" /> Supprimer
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} className="cursor-pointer">
            Fermer
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
