"use client";

import * as React from "react";
import {
  ArrowDownLeft, ArrowLeft, BadgeCheck, CalendarHeart, ChevronDown, ClockAlert, Contact, FilePenLine, HandCoins, History, Hourglass, Mail, Pencil,
  ReceiptText, Send, Timer, Undo2, UserPlus, type LucideIcon,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, AmountCell, DateCell } from "@workspace/ui/components/data-table";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { Illustration } from "@workspace/ui/components/illustration";
import { KpiCell, KpiSlab } from "@workspace/ui/components/kpi-slab";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PhotoPage } from "@workspace/ui/components/photo-hero";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts";
import { ShowMore } from "@workspace/ui/components/show-more";
import { Tabs, TabsContent } from "@workspace/ui/components/tabs";
import { Timeline } from "@workspace/ui/components/timeline";
import { toast } from "sonner";
import { CountedTabsList } from "@/components/features/common/CountedTabs";
import { CardEmpty } from "@/components/features/common/SectionCard";
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal";
import { FullScreenDocumentViewer } from "@/components/fullscreen-document-viewer";
import { InvoiceDetailsDialog } from "@/components/pages/invoices/InvoiceDetailsDialog";
import { InvoiceStatusBadge } from "@/components/pages/invoices/InvoiceStatusBadge";
import { QuoteDetailsDialog } from "@/components/pages/quotes/QuoteDetailsDialog";
import { QuoteStatusBadge } from "@/components/pages/quotes/QuoteStatusBadge";
import { dispatchCommandNavigation } from "@/lib/command-navigation";
import { useShowMore } from "@/lib/hooks/useShowMore";
import type { Client, CreditNote, Invoice, Quote, User } from "@/lib/store";
import { formatCurrency, formatNumberOnly } from "@/lib/utils";
import type { ClientBalance } from "@/lib/utils/client-balance";
import { averageDelay, clientHeadline, clientNextStep, clientSince, clientTimeline, settlementDelays, type ClientEventKind, type ClientFile, type ClientNextStep } from "@/lib/utils/client-file";
import { formatDayInWords } from "@/lib/utils/date-time";
import { startDocumentFor } from "@/lib/utils/document-prefill";
import { displayDocumentNumber, documentTitle } from "@/lib/utils/document-number";
import { openMailTo } from "@/lib/utils/external-link";
import { capitalize, countInWords } from "@/lib/utils/french";
import { PaymentDelayCard } from "./PaymentDelayCard";
import { ClientActionsMenu, clientRights, type ClientHandlers } from "./ClientViews";

interface ClientSheetProps extends Omit<ClientHandlers, "onViewDetails"> {
  client: Client;
  /** Situation du client, calculée comme dans la liste (lib/utils/client-balance.ts). */
  balance: ClientBalance;
  file: ClientFile;
  creditNotes: CreditNote[];
  user: User | null;
  todayIso: string;
  onBack: () => void;
}

const ROWS = 6;
const EVENTS = 8;

/** Fiche client pleine page (ADR-0109) : ce qu'il doit, comment il paie, ses documents et son histoire. */
export function ClientSheet({ client, balance, file, creditNotes, user, todayIso, onBack, ...handlers }: ClientSheetProps) {
  const [openInvoice, setOpenInvoice] = React.useState<Invoice | null>(null);
  const [openQuote, setOpenQuote] = React.useState<Quote | null>(null);
  const [preview, setPreview] = React.useState<{ type: "facture"; document: Invoice } | { type: "devis"; document: Quote } | null>(null);
  const [reminding, setReminding] = React.useState<Invoice | null>(null);
  const titleRef = React.useRef<HTMLHeadingElement>(null);

  // La fiche remplace la liste : le lecteur d'écran et le clavier repartent de son titre.
  React.useEffect(() => titleRef.current?.focus({ preventScroll: true }), [client.id]);

  const rights = clientRights(client, user);
  const delays = React.useMemo(() => settlementDelays(file), [file]);
  const events = React.useMemo(() => clientTimeline(client, file), [client, file]);
  const next = clientNextStep(file, balance, todayIso);
  const byId = (id: string) => file.invoices.find(({ invoice }) => invoice.id === id)?.invoice ?? null;

  return (
    <>
      <PhotoPage
        hero={
          <div className="flex flex-wrap items-center gap-x-6 gap-y-5">
            <Illustration
              name="boutique"
              className="-my-3 -ml-1.5 hidden h-[126px] w-auto shrink-0 drop-shadow-[0_18px_18px_rgba(3,10,40,.5)] @min-[760px]/hero:[@media(min-height:700px)]:block"
            />
            <div className="min-w-0 flex-[1_1_340px]">
              <button
                type="button"
                onClick={onBack}
                className="-ml-1.5 inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-1.5 text-sm font-semibold text-[#dfe8ff] hover:text-white hover:underline focus-visible:outline-3 focus-visible:outline-ring"
              >
                <ArrowLeft aria-hidden="true" className="size-4" />
                Tous les clients
              </button>
              <h1 ref={titleRef} tabIndex={-1} className="pt-0.5 text-[clamp(1.75rem,5.4cqi,2.25rem)] leading-[1.12] font-bold tracking-[-0.032em] text-balance break-words outline-none">
                {client.name}
              </h1>
              <p className="pt-1.5 text-[17px] leading-snug text-pretty text-[#e2eaff]">{clientHeadline(client, file, balance, todayIso)}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {rights.canInvoice && (
                <Button variant="white" onClick={() => startDocumentFor(client, "invoice")}>
                  <ReceiptText /> Facturer ce client
                </Button>
              )}
              <ContactPopover client={client} onEdit={rights.canEdit ? handlers.onEdit : undefined} />
              <ClientActionsMenu client={client} user={user} look="glass" {...handlers} />
            </div>
          </div>
        }
        slab={<ClientFigures client={client} balance={balance} file={file} todayIso={todayIso} />}
      >
        <div className="flex flex-wrap items-start gap-6 pt-6">
          <section aria-label="Dossier du client" className="panel @container/tableau min-w-0 flex-[999_1_540px] px-2.5 pt-3.5 pb-3">
            <Tabs defaultValue="invoices" className="gap-2.5">
              <CountedTabsList
                label="Dossier du client"
                className="px-1.5"
                tabs={[
                  { value: "invoices", label: "Factures", icon: ReceiptText, tone: "royal", count: file.invoices.length },
                  { value: "quotes", label: "Devis", icon: FilePenLine, tone: "violet", count: file.quotes.length },
                  { value: "history", label: "Historique", icon: History, tone: "turquoise", count: events.length },
                ]}
              />
              <TabsContent value="invoices">
                <InvoicesTab file={file} creditNotes={creditNotes} todayIso={todayIso} resetKey={client.id} onOpen={setOpenInvoice} />
              </TabsContent>
              <TabsContent value="quotes">
                <QuotesTab quotes={file.quotes} todayIso={todayIso} resetKey={client.id} onOpen={setOpenQuote} />
              </TabsContent>
              <TabsContent value="history">
                <HistoryTab events={events} todayIso={todayIso} resetKey={client.id} />
              </TabsContent>
            </Tabs>
          </section>
          <div className="flex min-w-0 flex-[1_1_360px] flex-col gap-6">
            <PaymentDelayCard delays={delays} todayIso={todayIso} onOpen={(id) => setOpenInvoice(byId(id))} />
            {next && <NextStepCard step={next} client={client} onOpenInvoice={setOpenInvoice} onOpenQuote={setOpenQuote} onRemind={setReminding} />}
          </div>
        </div>
      </PhotoPage>

      <InvoiceDetailsDialog
        isOpen={openInvoice !== null}
        onOpenChange={(open) => !open && setOpenInvoice(null)}
        invoice={openInvoice}
        creditNotes={creditNotes}
        onOpenPreview={(document) => {
          setOpenInvoice(null);
          setPreview({ type: "facture", document });
        }}
      />
      <QuoteDetailsDialog
        isOpen={openQuote !== null}
        onOpenChange={(open) => !open && setOpenQuote(null)}
        quote={openQuote}
        onOpenPreview={(document) => {
          setOpenQuote(null);
          setPreview({ type: "devis", document });
        }}
      />
      {preview && (
        <FullScreenDocumentViewer
          data={preview.document}
          type={preview.type}
          title={documentTitle(preview.type === "facture" ? "Facture" : "Devis", preview.document.number)}
          onClose={() => setPreview(null)}
        />
      )}
      {reminding && <ShareDocumentModal open onOpenChange={(open) => !open && setReminding(null)} document={reminding} type="invoice" />}
    </>
  );
}

function ContactPopover({ client, onEdit }: { client: Client; onEdit?: (client: Client) => void }) {
  const [open, setOpen] = React.useState(false);
  const rows: Array<[string, string | null | undefined]> = [
    ["E-mail", client.email],
    ["Téléphone", client.phone],
    ["Adresse", client.address],
    ["NIF", client.nif],
    ["RCCM", client.rccm],
  ];
  const write = async (email: string) => {
    try {
      await openMailTo(email);
    } catch {
      toast.error("La messagerie n'a pas pu s'ouvrir.", { description: `L'adresse du client est ${email}.` });
    }
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="glass">
          <Contact /> Contact <ChevronDown className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[346px]">
        <PopoverHeading title="Coordonnées" hint="Reprises sur les factures et les devis." />
        <dl className="text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-4 py-[7px]">
              <dt className="shrink-0 text-muted-foreground">{label}</dt>
              <dd className={value ? "min-w-0 text-right font-semibold break-words text-foreground tabular-nums select-text" : "text-muted-foreground"}>{value || "Non renseigné"}</dd>
            </div>
          ))}
        </dl>
        {(client.email || onEdit) && (
          <div className="flex gap-2 pt-3">
            {client.email && (
              <Button variant="soft" className="flex-1" onClick={() => void write(client.email!)}>
                <Mail /> Écrire
              </Button>
            )}
            {onEdit && (
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => {
                  setOpen(false);
                  onEdit(client);
                }}
              >
                <Pencil /> Modifier
              </Button>
            )}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}

function ClientFigures({ client, balance, file, todayIso }: { client: Client; balance: ClientBalance; file: ClientFile; todayIso: string }) {
  const waiting = file.invoices.filter(({ summary }) => summary.kind === "unpaid" || summary.kind === "partial");
  const nextDue = waiting.filter(({ summary }) => !summary.isOverdue).map(({ invoice }) => String(invoice.dueDate || "").slice(0, 10)).filter(Boolean).sort()[0];
  const settled = file.invoices.filter(({ summary }) => summary.kind === "paid").length;
  const average = averageDelay(settlementDelays(file));
  const since = clientSince(client, file, todayIso);
  const bills = (count: number) => `${capitalize(countInWords(count))} facture${count > 1 ? "s" : ""}`;
  return (
    <KpiSlab aria-label="Résumé du client">
      <KpiCell
        compact
        icon={HandCoins}
        tone="royal"
        label="À recevoir"
        value={formatNumberOnly(balance.remaining)}
        unit="FCFA"
        note={
          balance.overdue > 0 ? (
            <>
              dont <strong className="font-semibold text-corail-ink">{formatNumberOnly(balance.overdue)} en retard</strong>
            </>
          ) : waiting.length > 0 ? (
            `${bills(waiting.length)}${nextDue ? `, le ${formatDayInWords(nextDue, todayIso, "long")}` : ""}`
          ) : (
            "Rien à encaisser"
          )
        }
        detail={
          waiting.length > 0 ? (
            <>
              <PopoverHeading title="Ses factures à encaisser" />
              {waiting.slice(0, 5).map(({ invoice, summary }) => (
                <PopoverRow key={invoice.id} dot={summary.isOverdue ? "corail" : "royal"} label={displayDocumentNumber(invoice.number)} value={formatNumberOnly(summary.remaining)} />
              ))}
              {waiting.length > 5 && <p className="py-1.5 text-sm text-muted-foreground">Et {countInWords(waiting.length - 5)} de plus.</p>}
              <PopoverRule />
              <PopoverRow strong label="Total" value={formatCurrency(balance.remaining)} />
              <Button variant="secondary" className="mt-3 w-full" onClick={() => dispatchCommandNavigation(undefined, "invoices", client.name, "unpaid_any")}>
                Les ouvrir dans Factures
              </Button>
            </>
          ) : undefined
        }
      />
      <KpiCell
        compact
        icon={BadgeCheck}
        tone="turquoise"
        label="Déjà réglé"
        value={formatNumberOnly(balance.paid)}
        unit="FCFA"
        note={settled > 0 ? `${bills(settled)} soldée${settled > 1 ? "s" : ""}` : "Aucune facture soldée"}
        detail={
          balance.invoiceCount > 0 ? (
            <>
              <PopoverHeading title="Sa situation" hint="Factures émises et non annulées, avoirs déduits." />
              <PopoverRow label="Facturé TTC" value={formatNumberOnly(balance.invoiced)} />
              <PopoverRow dot="turquoise" label="Encaissé" value={formatNumberOnly(balance.paid)} />
              <PopoverRule />
              <PopoverRow strong label="Reste à payer" value={formatCurrency(balance.remaining)} />
              {balance.credit > 0 && <PopoverRow dot="ambre" label="En sa faveur" value={formatNumberOnly(balance.credit)} />}
            </>
          ) : undefined
        }
      />
      <KpiCell
        compact
        icon={Timer}
        tone="violet"
        label="Paie en moyenne en"
        value={average ? formatNumberOnly(average.days) : "—"}
        unit={average ? `jour${average.days > 1 ? "s" : ""}` : undefined}
        note={average ? (average.allowed !== null ? `Pour ${average.allowed} jours accordés` : `Sur ${countInWords(settled)} facture${settled > 1 ? "s" : ""}`) : "Pas encore de facture soldée"}
      />
      <KpiCell compact icon={CalendarHeart} tone="ambre" label="Client depuis" value={since?.value ?? "—"} unit={since?.unit} note={since?.note ?? "Date inconnue"} />
    </KpiSlab>
  );
}

const TAB_TABLE = "[--ligne:50px]";

function InvoicesTab({ file, creditNotes, todayIso, resetKey, onOpen }: { file: ClientFile; creditNotes: CreditNote[]; todayIso: string; resetKey: string; onOpen: (invoice: Invoice) => void }) {
  const { visible, remaining, showMore } = useShowMore(file.invoices, ROWS, resetKey);
  if (file.invoices.length === 0) {
    return (
      <div className="px-3.5 pb-2.5">
        <CardEmpty icon={<IconBubble icon={ReceiptText} />}>Aucune facture pour ce client. La première apparaîtra ici avec son échéance.</CardEmpty>
      </div>
    );
  }
  return (
    <>
      <DataTable variant="list" aria-label="Factures du client" className={TAB_TABLE}>
        <DataTableHead>
          <DataTableRow>
            <DataTableHeaderCell>Facture</DataTableHeaderCell>
            <DataTableHeaderCell className="@max-[519px]/tableau:hidden">Émise le</DataTableHeaderCell>
            <DataTableHeaderCell>État</DataTableHeaderCell>
            <DataTableHeaderCell align="right">Montant TTC</DataTableHeaderCell>
          </DataTableRow>
        </DataTableHead>
        <DataTableBody onKeyDown={moveBetweenRows}>
          {visible.map(({ invoice, summary }) => (
            <DataTableRow key={invoice.id}>
              <LeadCell
                title={summary.kind === "draft" ? "Brouillon" : displayDocumentNumber(invoice.number)}
                titleText={invoice.subject || undefined}
                className="w-[34%] max-w-none whitespace-nowrap"
                onOpen={() => onOpen(invoice)}
              />
              <DateCell className="@max-[519px]/tableau:hidden">{formatDayInWords(invoice.date, todayIso)}</DateCell>
              <DataTableCell className="py-2 whitespace-nowrap">
                <InvoiceStatusBadge invoice={invoice} creditNotes={creditNotes} />
              </DataTableCell>
              <AmountCell>{formatNumberOnly(invoice.total)}</AmountCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>
      <ShowMore remaining={remaining} noun="factures" onClick={showMore} />
    </>
  );
}

function QuotesTab({ quotes, todayIso, resetKey, onOpen }: { quotes: Quote[]; todayIso: string; resetKey: string; onOpen: (quote: Quote) => void }) {
  const { visible, remaining, showMore } = useShowMore(quotes, ROWS, resetKey);
  if (quotes.length === 0) {
    return (
      <div className="px-3.5 pb-2.5">
        <CardEmpty icon={<IconBubble icon={FilePenLine} tone="violet" />}>Aucun devis pour ce client.</CardEmpty>
      </div>
    );
  }
  return (
    <>
      <DataTable variant="list" aria-label="Devis du client" className={TAB_TABLE}>
        <DataTableHead>
          <DataTableRow>
            <DataTableHeaderCell>Devis</DataTableHeaderCell>
            <DataTableHeaderCell className="@max-[519px]/tableau:hidden">Établi le</DataTableHeaderCell>
            <DataTableHeaderCell>État</DataTableHeaderCell>
            <DataTableHeaderCell align="right">Montant TTC</DataTableHeaderCell>
          </DataTableRow>
        </DataTableHead>
        <DataTableBody onKeyDown={moveBetweenRows}>
          {visible.map((quote) => (
            <DataTableRow key={quote.id}>
              <LeadCell
                title={displayDocumentNumber(quote.number)}
                titleText={quote.subject || undefined}
                className="w-[34%] max-w-none whitespace-nowrap"
                onOpen={() => onOpen(quote)}
              />
              <DateCell className="@max-[519px]/tableau:hidden">{formatDayInWords(quote.date, todayIso)}</DateCell>
              <DataTableCell className="py-2 whitespace-nowrap">
                <QuoteStatusBadge quote={quote} />
              </DataTableCell>
              <AmountCell>{formatNumberOnly(quote.total)}</AmountCell>
            </DataTableRow>
          ))}
        </DataTableBody>
      </DataTable>
      <ShowMore remaining={remaining} noun="devis" onClick={showMore} />
    </>
  );
}

const EVENT_LOOK: Record<ClientEventKind, { icon: LucideIcon; tone: Tone }> = {
  payment: { icon: ArrowDownLeft, tone: "turquoise" },
  creditNote: { icon: Undo2, tone: "ambre" },
  invoice: { icon: ReceiptText, tone: "royal" },
  quote: { icon: FilePenLine, tone: "violet" },
  created: { icon: UserPlus, tone: "neutre" },
};

function HistoryTab({ events, todayIso, resetKey }: { events: ReturnType<typeof clientTimeline>; todayIso: string; resetKey: string }) {
  const { visible, remaining, showMore } = useShowMore(events, EVENTS, resetKey);
  if (events.length === 0) {
    return (
      <div className="px-3.5 pb-2.5">
        <CardEmpty icon={<IconBubble icon={History} tone="turquoise" />}>Rien à raconter pour le moment. Les devis, factures et paiements s&apos;ajouteront ici.</CardEmpty>
      </div>
    );
  }
  return (
    <>
      <Timeline
        events={visible.map((event) => ({ id: event.id, ...EVENT_LOOK[event.kind], title: event.title, when: formatDayInWords(event.day, todayIso), text: event.text }))}
      />
      <ShowMore remaining={remaining} noun="évènements" onClick={showMore} />
    </>
  );
}

/** Ce qui attend une décision pour ce client, avec les deux gestes possibles. */
function NextStepCard({ step, client, onOpenInvoice, onOpenQuote, onRemind }: {
  step: ClientNextStep;
  client: Client;
  onOpenInvoice: (invoice: Invoice) => void;
  onOpenQuote: (quote: Quote) => void;
  onRemind: (invoice: Invoice) => void;
}) {
  const look = step.kind === "overdue" ? ({ icon: ClockAlert, tone: "corail" } as const) : step.kind === "credit" ? ({ icon: Undo2, tone: "ambre" } as const) : ({ icon: Hourglass, tone: "violet" } as const);
  return (
    <section aria-label="Prochaine étape" className="panel px-5 py-[18px]">
      <div className="flex items-start gap-3.5">
        <IconBubble {...look} className="size-[42px] [&_svg]:size-5" />
        <div className="min-w-0 flex-1">
          <h2 className="text-base font-bold tracking-[-0.01em] text-pretty">{step.title}</h2>
          <p className="pt-0.5 text-sm text-pretty text-muted-foreground tabular-nums">{step.text}</p>
        </div>
      </div>
      <div className="flex gap-2 pt-3.5">
        {step.kind === "overdue" && (
          <>
            <Button variant="soft" className="flex-1" onClick={() => onRemind(step.invoice)}>
              <Send /> Relancer
            </Button>
            <Button variant="outline" onClick={() => onOpenInvoice(step.invoice)}>Voir la facture</Button>
          </>
        )}
        {step.kind === "quote" && (
          <Button variant="soft" className="flex-1" onClick={() => onOpenQuote(step.quote)}>
            <FilePenLine /> Voir le devis
          </Button>
        )}
        {step.kind === "credit" && (
          <Button variant="soft" className="flex-1" onClick={() => dispatchCommandNavigation(undefined, "credit-notes", client.name)}>
            <Undo2 /> Voir ses avoirs
          </Button>
        )}
      </div>
    </section>
  );
}
