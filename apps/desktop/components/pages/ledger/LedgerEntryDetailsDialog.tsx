"use client";

import * as React from "react";
import { ArrowDownLeft, ArrowUpRight, Lock, ReceiptText, Trash2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { DetailsDialog, DetailsNote, DetailsRows, DetailsSection, FactStrip } from "@/components/features/common/DetailsDialog";
import { useStore } from "@/lib/store";
import { dispatchCommandNavigation } from "@/lib/command-navigation";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatTimestamp } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { cleanLedgerText, isLinkedLedgerEntry, ledgerEntryTitle } from "@/lib/utils/ledger";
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

/** Fiche d'une écriture. Celle d'un document ne se corrige pas ici : on y propose d'ouvrir la facture. */
export function LedgerEntryDetailsDialog({ isOpen, onOpenChange, entry, onDeleteRequest }: LedgerEntryDetailsDialogProps) {
  const proof = useLedgerProof(isOpen ? entry : null);
  const invoice = useStore((state) => (entry?.linkedInvoiceId ? state.invoices.find((item) => item.id === entry.linkedInvoiceId) : undefined));
  if (!entry) return null;

  const isIncome = entry.type === "IN";
  const isLinked = isLinkedLedgerEntry(entry);
  const { title } = ledgerEntryTitle(entry);
  const close = () => onOpenChange(false);

  return (
    <DetailsDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      className="sm:max-w-xl"
      media={<IconBubble icon={isIncome ? ArrowDownLeft : ArrowUpRight} tone={isIncome ? "turquoise" : "neutre"} className="size-12 [&_svg]:size-[22px]" />}
      title={title}
      description={entry.category || "Sans catégorie"}
      status={<StatusPill tone={isIncome ? "turquoise" : "neutre"}>{isIncome ? "Recette" : "Dépense"}</StatusPill>}
      footer={
        <>
          {!isLinked && onDeleteRequest && (
            <Button
              variant="ghost"
              className="mr-auto text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => {
                close();
                onDeleteRequest(entry);
              }}
            >
              <Trash2 /> Supprimer
            </Button>
          )}
          <Button variant="outline" onClick={close}>Fermer</Button>
          {invoice && (
            <Button
              onClick={() => {
                close();
                dispatchCommandNavigation(undefined, "invoices", displayDocumentNumber(invoice.number));
              }}
            >
              <ReceiptText /> Ouvrir la facture
            </Button>
          )}
        </>
      }
    >
      <FactStrip
        facts={[
          { label: "Montant", value: `${isIncome ? "+" : "−"} ${formatCurrency(entry.amount)}`, tone: isIncome ? "turquoise" : undefined },
          { label: "Date", value: formatDate(entry.date) || "—" },
          { label: "Règlement", value: entry.paymentMethod || "—" },
        ]}
      />
      <DetailsRows
        rows={[
          ["Libellé", cleanLedgerText(entry.description) || "Sans libellé"],
          [isIncome ? "Payé par" : "Dépense faite par", entry.counterparty || "Non renseigné"],
          ["Référence", cleanLedgerText(entry.reference) || "Non renseignée"],
          ["Saisie par", `${entry.createdByName || "Utilisateur inconnu"}${entry.createdAt ? `, le ${formatTimestamp(entry.createdAt)}` : ""}`],
        ]}
      />
      {proof.state !== "none" && (
        <DetailsSection title="Justificatif" action={proof.state === "ready" && <DownloadProofLink entry={entry} image={proof.image} />}>
          <ProofPreview proof={proof} className="max-h-64" imageClassName="max-h-60" />
        </DetailsSection>
      )}
      {isLinked && (
        <DetailsNote icon={Lock}>
          Cette écriture vient d&apos;une facture, d&apos;un règlement ou d&apos;un avoir. Pour la corriger, modifiez le document concerné&nbsp;:
          elle ne se supprime pas ici.
        </DetailsNote>
      )}
    </DetailsDialog>
  );
}
