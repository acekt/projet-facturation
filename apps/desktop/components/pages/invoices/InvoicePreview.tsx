"use client";

import * as React from "react";
import { Ban, CalendarDays, CircleCheck, ClockAlert, Info, Pencil, Send, type LucideIcon } from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { DocumentPreview } from "@/components/features/common/DocumentPreview";
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal";
import type { CreditNote, Invoice, User } from "@/lib/store";
import { formatNumberOnly, getLocalTodayIso } from "@/lib/utils";
import { daysBetween, formatDayInWords } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { getInvoicePaymentSummary, type InvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { InvoiceActionsMenu, invoiceRights, type InvoiceHandlers } from "./InvoiceViews";

/** Ce qu'il faut savoir de la facture, en une phrase : retard, échéance, règlement ou brouillon. */
export function invoiceNote(invoice: Invoice, summary: InvoicePaymentSummary, todayIso: string): { text: string; tone: Tone; icon: LucideIcon } {
  const received = summary.paid > 0 ? `${formatNumberOnly(summary.paid)} FCFA déjà reçus. ` : "";
  const credited = summary.credited > 0 ? `${formatNumberOnly(summary.credited)} FCFA déduits par avoir. ` : "";
  if (summary.kind === "draft") return { text: "Sans numéro tant qu'elle n'est pas émise. Elle reste modifiable.", tone: "neutre", icon: Pencil };
  if (summary.kind === "cancelled") return { text: "Annulée par un avoir. Rien à encaisser.", tone: "neutre", icon: Ban };
  if (summary.kind === "paid") {
    const last = (invoice.payments ?? []).map((payment) => String(payment.date ?? "").slice(0, 10)).sort().at(-1);
    const day = formatDayInWords(last, todayIso, "long", "");
    return { text: `${credited}Soldée${day ? ` le ${day}` : ""}. Rien à faire.`, tone: "turquoise", icon: CircleCheck };
  }
  const due = String(invoice.dueDate || "").slice(0, 10);
  if (summary.isOverdue) {
    const days = due ? daysBetween(due, todayIso) : 0;
    return { text: `${received}${credited}En retard${days > 0 ? ` de ${days} jour${days > 1 ? "s" : ""}` : ""}.`, tone: "corail", icon: ClockAlert };
  }
  if (!due) return { text: `${received}${credited}Aucune échéance fixée.`, tone: "royal", icon: Info };
  const when = due === todayIso ? "Échéance aujourd'hui" : `Échéance le ${formatDayInWords(due, todayIso, "long")}`;
  return { text: `${received}${credited}${when}.${received || credited ? "" : " Rien à faire pour l'instant."}`, tone: "royal", icon: CalendarDays };
}

interface InvoicePreviewProps extends InvoiceHandlers {
  invoice: Invoice;
  creditNotes?: CreditNote[];
  user: User | null;
  isDownloading: string | null;
}

/** Aperçu de la facture choisie dans la liste. */
export const InvoicePreview = React.forwardRef<HTMLElement, InvoicePreviewProps>(function InvoicePreview(
  { invoice, creditNotes, user, isDownloading, ...handlers },
  ref
) {
  const [isSharing, setIsSharing] = React.useState(false);
  const summary = getInvoicePaymentSummary(invoice, creditNotes);
  const rights = invoiceRights(invoice, summary, user, Boolean(handlers.onEmitCreditNote));

  const primary =
    summary.kind === "draft" && rights.canEditDraft
      ? { label: "Reprendre", icon: Pencil, onClick: () => handlers.onEdit(invoice.id) }
      : rights.canShare
        ? { label: summary.isOverdue ? "Relancer" : "Envoyer au client", icon: Send, onClick: () => setIsSharing(true) }
        : { label: "Voir les détails", icon: Info, onClick: () => handlers.onViewDetails(invoice) };

  const toReceive = summary.kind === "unpaid" || summary.kind === "partial";
  return (
    <>
      <DocumentPreview
        ref={ref}
        label="Aperçu de la facture"
        type="facture"
        data={invoice}
        title={invoice.clientName || "Sans client"}
        number={summary.kind === "draft" ? "Brouillon" : displayDocumentNumber(invoice.number)}
        amount={formatNumberOnly(toReceive ? summary.remaining : invoice.total)}
        amountLabel={toReceive ? "FCFA à recevoir" : summary.kind === "paid" ? "FCFA réglés" : summary.kind === "draft" ? "FCFA, à émettre" : "FCFA annulés"}
        note={invoiceNote(invoice, summary, getLocalTodayIso())}
        primary={primary}
        onExpand={() => handlers.onPreview(invoice)}
        onDownload={() => handlers.onDownloadPDF(invoice)}
        isDownloading={isDownloading === invoice.id}
        menu={<InvoiceActionsMenu invoice={invoice} creditNotes={creditNotes} user={user} isDownloading={isDownloading} onShare={() => setIsSharing(true)} look="outline" {...handlers} />}
      />
      {isSharing && <ShareDocumentModal open onOpenChange={(open) => !open && setIsSharing(false)} document={invoice} type="invoice" />}
    </>
  );
});
