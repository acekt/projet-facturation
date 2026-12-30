"use client";

import * as React from "react";
import { Eye, FileCheck2, Info, Pencil, Send } from "lucide-react";
import { DocumentPreview } from "@/components/features/common/DocumentPreview";
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal";
import type { Invoice, Quote, User } from "@/lib/store";
import { formatNumberOnly, getLocalTodayIso } from "@/lib/utils";
import { formatDayInWords } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { quoteState } from "@/lib/utils/document-status";
import { QUOTE_LOOK } from "./QuoteStatusBadge";
import { QuoteActionsMenu, quoteRights, type QuoteHandlers } from "./QuoteViews";

/** Ce qu'il faut savoir du devis, en une phrase : où en est la réponse du client, et jusqu'à quand. */
export function quoteNote(quote: Quote, todayIso: string, { canEdit, invoiceNumber }: { canEdit: boolean; /** Facture née de ce devis. */ invoiceNumber?: string }): string {
  const { key } = quoteState(quote, todayIso);
  const until = formatDayInWords(quote.validUntil, todayIso, "long", "");
  const validity = until ? `Valable jusqu'au ${until}.` : "Sans date limite.";
  switch (key) {
    case "draft":
      return "Brouillon\u00a0: à terminer avant de l'envoyer.";
    case "waiting":
      return `Pas encore marqué comme envoyé. ${validity}`;
    case "sent":
      return `Envoyé, en attente de réponse. ${validity}`;
    case "converted":
      return invoiceNumber ? `Converti en facture ${invoiceNumber}.` : "Converti en facture.";
    case "refused":
      return "Refusé par le client. Il ne se modifie plus.";
    case "expired":
      return `Expiré${until ? ` depuis le ${until}` : ""}.${canEdit ? " Changez sa date de validité pour le relancer." : ""}`;
  }
}

interface QuotePreviewProps extends QuoteHandlers {
  quote: Quote;
  /** Facture née de ce devis, si elle existe encore. */
  invoice?: Invoice;
  onViewInvoice: (invoice: Invoice) => void;
  user: User | null;
  isDownloading: string | null;
}

/** Aperçu du devis choisi dans la liste. */
export const QuotePreview = React.forwardRef<HTMLElement, QuotePreviewProps>(function QuotePreview(
  { quote, invoice, onViewInvoice, user, isDownloading, ...handlers },
  ref
) {
  const [isSharing, setIsSharing] = React.useState(false);
  const todayIso = getLocalTodayIso();
  const { key } = quoteState(quote, todayIso);
  const rights = quoteRights(quote, user);

  // L'étape suivante du devis ; à défaut, sa fiche.
  const primary =
    key === "draft" && rights.canEdit
      ? { label: "Reprendre", icon: Pencil, onClick: () => handlers.onEdit(quote.id) }
      : key === "expired" && rights.canEdit
        ? { label: "Modifier", icon: Pencil, onClick: () => handlers.onEdit(quote.id) }
        : key === "waiting"
          ? { label: "Envoyer au client", icon: Send, onClick: () => setIsSharing(true) }
          : key === "sent" && rights.canConvert
            ? { label: "Convertir en facture", icon: FileCheck2, onClick: () => handlers.onConvertToInvoice(quote.id) }
            : key === "converted" && invoice
              ? { label: "Voir la facture", icon: Eye, onClick: () => onViewInvoice(invoice) }
              : { label: "Voir les détails", icon: Info, onClick: () => handlers.onViewDetails(quote) };

  return (
    <>
      <DocumentPreview
        ref={ref}
        label="Aperçu du devis"
        type="devis"
        data={quote}
        title={quote.clientName || "Sans client"}
        number={displayDocumentNumber(quote.number)}
        amount={formatNumberOnly(quote.total)}
        amountLabel="FCFA TTC"
        note={{
          text: quoteNote(quote, todayIso, { canEdit: rights.canEdit, invoiceNumber: invoice && displayDocumentNumber(invoice.number) }),
          ...QUOTE_LOOK[key],
        }}
        primary={primary}
        onExpand={() => handlers.onPreview(quote)}
        onDownload={() => handlers.onDownloadPDF(quote)}
        isDownloading={isDownloading === quote.id}
        menu={<QuoteActionsMenu quote={quote} user={user} isDownloading={isDownloading} onShare={() => setIsSharing(true)} look="outline" {...handlers} />}
      />
      {isSharing && <ShareDocumentModal open onOpenChange={(open) => !open && setIsSharing(false)} document={quote} type="quote" />}
    </>
  );
});
