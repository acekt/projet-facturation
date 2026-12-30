"use client";

import * as React from "react";
import { Boxes, CalendarX2 } from "lucide-react";
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog";
import { DetailsNote, DetailsRows } from "@/components/features/common/DetailsDialog";
import { ClientAvatar } from "@/components/pages/clients/ClientStateBadge";
import type { Client, DraftItem, Service } from "@/lib/store";
import { formatDate, formatNumberOnly } from "@/lib/utils";
import { stockLeaving } from "@/lib/utils/document-draft";
import { listInWords, plural } from "@/lib/utils/french";

interface InvoiceReviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  client: Client | null;
  total: number;
  issueDate: string;
  dueDate: string;
  /** Numéro que le serveur attribuerait maintenant. */
  number: string | null;
  /** Date refusée par la numérotation : dite avant d'essayer. */
  numberingError: string | null;
  items: readonly DraftItem[];
  services: readonly Service[];
  /** `false` si l'émission a échoué : la fenêtre reste ouverte. */
  onIssue: () => Promise<boolean>;
}

/**
 * Dernière lecture avant l'émission (ADR-0109). Une facture émise ne se modifie plus : un seul clic l'émettait depuis la
 * saisie, sans rien rappeler de ce qui partait.
 */
export function InvoiceReviewDialog({ open, onOpenChange, client, total, issueDate, dueDate, number, numberingError, items, services, onIssue }: InvoiceReviewDialogProps) {
  const leaving = stockLeaving(items, services);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Émettre cette facture&nbsp;?"
      description="Une fois émise, elle ne se modifie plus : une correction passe par un avoir. Vous pourrez l'imprimer ou l'envoyer juste après."
      confirmLabel="Émettre la facture"
      pendingLabel="Émission…"
      cancelLabel="Revenir à la saisie"
      tone="default"
      onConfirm={onIssue}
    >
      <div className="space-y-4">
        <div className="flex items-center gap-3.5 rounded-2xl border border-border bg-surface-sunken p-4">
          {client && <ClientAvatar client={client} className="size-11" />}
          <p className="min-w-0 flex-1 text-base font-bold break-words">{client?.name}</p>
          <p className="text-right text-2xl leading-tight font-bold tracking-[-0.03em] whitespace-nowrap tabular-nums">
            {formatNumberOnly(total)}
            <span className="text-sm font-medium tracking-normal text-muted-foreground"> FCFA</span>
            <span className="block text-xs font-normal tracking-normal text-muted-foreground">Total TTC</span>
          </p>
        </div>
        <DetailsRows
          rows={[
            ["Numéro prévu", number ?? "Attribué à l'émission"],
            ["Date de la facture", formatDate(issueDate)],
            ["Date d'échéance", formatDate(dueDate)],
            ["Articles", `${items.length} ligne${plural(items.length)}`],
          ]}
        />
        {numberingError && <DetailsNote icon={CalendarX2} tone="corail">{numberingError}</DetailsNote>}
        {leaving.length > 0 && (
          <DetailsNote icon={Boxes}>
            {`Sortie de stock à l'émission\u00a0: ${listInWords(leaving.map((entry) => `${entry.requested.toLocaleString("fr-FR")} × ${entry.name}`))}.`}
          </DetailsNote>
        )}
      </div>
    </ConfirmDialog>
  );
}
