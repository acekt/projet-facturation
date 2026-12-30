import type { Client, CreditNote, Invoice, Quote } from "@/lib/store";
import { formatCurrency, formatNumberOnly } from "@/lib/utils";
import type { ClientBalance } from "@/lib/utils/client-balance";
import { daysBetween, timestampToIsoDay } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { quoteState, quoteStatusFilter } from "@/lib/utils/document-status";
import { capitalize, countInWords } from "@/lib/utils/french";
import { getInvoicePaymentSummary, isActiveCreditNote, type InvoicePaymentSummary } from "@/lib/utils/invoice-payment";

/**
 * Fiche d'un client (ADR-0109) : ses documents, son délai de paiement, sa prochaine étape. Tout vient des documents déjà
 * chargés, avec les règles de la page Factures : la fiche ne peut pas annoncer un autre état que la liste.
 */

export function isInactiveClient(client: Pick<Client, "status">): boolean {
  return ["inactive", "inactif"].includes(String(client.status || "").trim().toLowerCase());
}

export type ClientStateKey = "inactive" | "overdue" | "due" | "settled" | "none";

/** État d'un client dans la liste : ce qu'il doit passe avant tout, sauf s'il ne peut plus être facturé. */
export function clientState(client: Pick<Client, "status">, balance: ClientBalance): { key: ClientStateKey; label: string } {
  if (isInactiveClient(client)) return { key: "inactive", label: "Inactif" };
  if (balance.overdue > 0) return { key: "overdue", label: "En retard" };
  if (balance.remaining > 0) return { key: "due", label: "À recevoir" };
  return balance.invoiceCount > 0 ? { key: "settled", label: "À jour" } : { key: "none", label: "Aucune facture" };
}

export interface InvoiceWithSummary {
  invoice: Invoice;
  summary: InvoicePaymentSummary;
}

export interface ClientFile {
  /** Du plus récent au plus ancien, brouillons et annulées compris. */
  invoices: InvoiceWithSummary[];
  quotes: Quote[];
  creditNotes: CreditNote[];
}

const isoDay = (value: string | null | undefined) => String(value ?? "").slice(0, 10);
const newestFirst = (a: { date: string; number: string }, b: { date: string; number: string }) =>
  isoDay(b.date).localeCompare(isoDay(a.date)) || String(b.number).localeCompare(String(a.number), "fr", { numeric: true });

export function buildClientFile(
  client: Pick<Client, "id" | "name">,
  documents: { invoices?: Invoice[]; quotes?: Quote[]; creditNotes?: CreditNote[] },
  todayIso: string
): ClientFile {
  // D'anciens documents n'ont que le nom du client, sans son identifiant.
  const isTheirs = (doc: { clientId?: string | null; clientName?: string | null; deletedAt?: string | null }) =>
    !doc.deletedAt && (doc.clientId ? doc.clientId === client.id : doc.clientName === client.name);
  const creditNotes = (documents.creditNotes ?? []).filter(isTheirs).sort(newestFirst);
  return {
    invoices: (documents.invoices ?? [])
      .filter(isTheirs)
      .sort(newestFirst)
      .map((invoice) => ({ invoice, summary: getInvoicePaymentSummary(invoice, documents.creditNotes, todayIso) })),
    quotes: (documents.quotes ?? []).filter(isTheirs).sort(newestFirst),
    creditNotes,
  };
}

export interface SettlementDelay {
  id: string;
  number: string;
  issuedOn: string;
  settledOn: string;
  amount: number;
  /** Jours entre l'émission et le dernier règlement. */
  days: number;
  /** Jours accordés ; nul si la facture n'a pas d'échéance. */
  allowed: number | null;
}

/** Délai de chaque facture soldée par paiement, de la plus ancienne à la plus récente. */
export function settlementDelays({ invoices }: Pick<ClientFile, "invoices">): SettlementDelay[] {
  const delays: SettlementDelay[] = [];
  for (const { invoice, summary } of invoices) {
    if (summary.kind !== "paid") continue;
    const issuedOn = isoDay(invoice.date);
    const settledOn = (invoice.payments ?? []).map((payment) => isoDay(payment.date)).sort().at(-1);
    if (!issuedOn || !settledOn) continue;
    const due = isoDay(invoice.dueDate);
    // Un acompte versé avant la facture ne donne pas un délai négatif.
    const days = Math.max(0, daysBetween(issuedOn, settledOn));
    if (Number.isNaN(days)) continue;
    delays.push({ id: invoice.id, number: invoice.number, issuedOn, settledOn, amount: invoice.total, days, allowed: due ? Math.max(0, daysBetween(issuedOn, due)) : null });
  }
  return delays.reverse();
}

export const isLateSettlement = (delay: SettlementDelay) => delay.allowed !== null && delay.days > delay.allowed;

export function averageDelay(delays: SettlementDelay[]): { days: number; /** Délai accordé, s'il est le même partout. */ allowed: number | null } | null {
  if (delays.length === 0) return null;
  const allowed = new Set(delays.map((delay) => delay.allowed));
  return {
    days: Math.round(delays.reduce((sum, delay) => sum + delay.days, 0) / delays.length),
    allowed: allowed.size === 1 ? delays[0].allowed : null,
  };
}

const monthYear = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });

/** « 2 ans », « Depuis mars 2024 » : du premier document ou de la création de la fiche, selon ce qui est venu en premier. */
export function clientSince(client: Pick<Client, "createdAt">, file: ClientFile, todayIso: string): { value: string; unit?: string; note: string } | null {
  const days = [
    timestampToIsoDay(client.createdAt),
    ...file.invoices.map(({ invoice }) => isoDay(invoice.date)),
    ...file.quotes.map((quote) => isoDay(quote.date)),
  ].filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day) && day <= todayIso);
  const first = days.sort()[0];
  if (!first) return null;
  const note = `Depuis ${monthYear.format(new Date(`${first}T00:00:00Z`))}`;
  const [year, month, day] = first.split("-").map(Number);
  const [nowYear, nowMonth, nowDay] = todayIso.split("-").map(Number);
  const months = (nowYear - year) * 12 + (nowMonth - month) - (nowDay < day ? 1 : 0);
  if (months >= 12) return { value: String(Math.floor(months / 12)), unit: months >= 24 ? "ans" : "an", note };
  if (months >= 1) return { value: String(months), unit: "mois", note };
  const elapsed = daysBetween(first, todayIso);
  return elapsed === 0 ? { value: "Aujourd'hui", note } : { value: String(elapsed), unit: elapsed > 1 ? "jours" : "jour", note };
}

const overdueDays = (invoice: Invoice, todayIso: string) => Math.max(0, daysBetween(isoDay(invoice.dueDate) || todayIso, todayIso));
const days = (count: number) => `${count} jour${count > 1 ? "s" : ""}`;

/** Factures en retard, la plus ancienne échéance d'abord. */
export function overdueInvoices(file: Pick<ClientFile, "invoices">): InvoiceWithSummary[] {
  return file.invoices.filter(({ summary }) => summary.isOverdue).sort((a, b) => isoDay(a.invoice.dueDate).localeCompare(isoDay(b.invoice.dueDate)));
}

/** Échéances manquées parmi les factures déjà soldées. `null` : moins de deux factures soldées, on ne peut rien en dire. */
export function paymentHabit(file: ClientFile): { missed: number; total: number } | null {
  const delays = settlementDelays(file).filter((delay) => delay.allowed !== null);
  return delays.length < 2 ? null : { missed: delays.filter(isLateSettlement).length, total: delays.length };
}

/** La phrase sous le nom du client : ce qu'il faut savoir avant de l'appeler. */
export function clientHeadline(client: Pick<Client, "status">, file: ClientFile, balance: ClientBalance, todayIso: string): string {
  if (isInactiveClient(client)) return "Client inactif : il ne peut plus être facturé.";
  const late = overdueInvoices(file);
  if (late.length > 0) {
    const oldest = overdueDays(late[0].invoice, todayIso);
    if (late.length === 1) return `Une facture en retard${oldest > 0 ? ` de ${days(oldest)}` : ""}.`;
    return `${capitalize(countInWords(late.length))} factures en retard${oldest > 0 ? `, la plus ancienne de ${days(oldest)}` : ""}.`;
  }
  const habit = paymentHabit(file);
  if (habit) {
    const { missed, total } = habit;
    if (missed === 0) return "Bon payeur : toujours réglé avant l'échéance.";
    return `${missed} facture${missed > 1 ? "s" : ""} sur ${total} ${missed > 1 ? "réglées" : "réglée"} après l'échéance.`;
  }
  if (balance.remaining > 0) return "Rien en retard.";
  return balance.invoiceCount > 0 ? "Tout est réglé." : "Aucune facture émise pour le moment.";
}

export type ClientNextStep =
  | { kind: "overdue"; invoice: Invoice; count: number; title: string; text: string }
  | { kind: "credit"; title: string; text: string }
  | { kind: "quote"; quote: Quote; title: string; text: string };

/** Ce qui attend une décision : un retard, puis un trop-perçu à rendre, puis un devis sans réponse. */
export function clientNextStep(file: ClientFile, balance: ClientBalance, todayIso: string): ClientNextStep | null {
  const late = overdueInvoices(file);
  if (late.length > 0) {
    const { invoice, summary } = late[0];
    const waited = overdueDays(invoice, todayIso);
    return {
      kind: "overdue",
      invoice,
      count: late.length,
      title: `${displayDocumentNumber(invoice.number)} n'est pas réglée`,
      text: `${formatCurrency(summary.remaining)}${waited > 0 ? `, ${days(waited)} de retard` : ", échéance dépassée"}.`,
    };
  }
  if (balance.credit > 0) {
    return { kind: "credit", title: `${formatCurrency(balance.credit)} en sa faveur`, text: "Trop-perçu à lui rendre, ou à garder pour une prochaine facture." };
  }
  const quote = file.quotes
    .filter((candidate) => quoteStatusFilter(candidate) === "pending")
    .sort((a, b) => (isoDay(a.validUntil) || "9999").localeCompare(isoDay(b.validUntil) || "9999"))[0];
  if (!quote) return null;
  const { validity } = quoteState(quote, todayIso);
  return {
    kind: "quote",
    quote,
    title: `${displayDocumentNumber(quote.number)} attend une réponse`,
    text: `${formatCurrency(quote.total)}${validity ? `, ${validity.charAt(0).toLowerCase()}${validity.slice(1)}` : ""}.`,
  };
}

export type ClientEventKind = "payment" | "creditNote" | "invoice" | "quote" | "created";

export interface ClientEvent {
  id: string;
  kind: ClientEventKind;
  day: string;
  title: string;
  text: string;
}

/** Le même jour, l'étape la plus avancée d'abord : le paiement avant la facture, la facture avant son devis. */
const EVENT_ORDER: Record<ClientEventKind, number> = { payment: 0, creditNote: 1, invoice: 2, quote: 3, created: 4 };

export function clientTimeline(client: Pick<Client, "id" | "createdAt">, file: ClientFile): ClientEvent[] {
  const events: ClientEvent[] = [];
  const quoteNumbers = new Map(file.quotes.map((quote) => [quote.id, displayDocumentNumber(quote.number)]));
  for (const { invoice, summary } of file.invoices) {
    if (summary.kind === "draft") continue;
    const number = displayDocumentNumber(invoice.number);
    const origin = invoice.quoteId ? quoteNumbers.get(invoice.quoteId) : undefined;
    events.push({ id: invoice.id, kind: "invoice", day: isoDay(invoice.date), title: "Facture émise", text: `${number}, ${formatCurrency(invoice.total)}${origin ? `, issue du devis ${origin}` : ""}` });
    const payments = [...(invoice.payments ?? [])].sort((a, b) => isoDay(a.date).localeCompare(isoDay(b.date)));
    payments.forEach((payment, index) => {
      const settles = summary.kind === "paid" && index === payments.length - 1;
      events.push({
        id: payment.id,
        kind: "payment",
        day: isoDay(payment.date),
        title: "Paiement reçu",
        text: `${formatCurrency(payment.amount)}${paidWith(payment.paymentMethod)}, ${number}${settles ? " soldée" : ""}`,
      });
    });
  }
  for (const quote of file.quotes) {
    const kind = quoteStatusFilter(quote);
    if (kind === "draft") continue;
    const outcome = kind === "CONVERTI" ? ", accepté" : kind === "REFUSE" ? ", refusé" : "";
    events.push({ id: quote.id, kind: "quote", day: isoDay(quote.date), title: "Devis établi", text: `${displayDocumentNumber(quote.number)}, ${formatCurrency(quote.total)}${outcome}` });
  }
  for (const note of file.creditNotes) {
    const text = `${displayDocumentNumber(note.number)}, ${formatCurrency(note.total)}${isActiveCreditNote(note) ? "" : ", annulé"}`;
    events.push({ id: note.id, kind: "creditNote", day: isoDay(note.date), title: "Avoir émis", text: note.reason ? `${text}. ${note.reason}` : text });
  }
  const created = timestampToIsoDay(client.createdAt);
  if (created) events.push({ id: `fiche-${client.id}`, kind: "created", day: created, title: "Fiche créée", text: "Ajouté à votre base de clients" });
  return events.filter((event) => event.day).sort((a, b) => b.day.localeCompare(a.day) || EVENT_ORDER[a.kind] - EVENT_ORDER[b.kind]);
}

/** « en espèces », « par virement bancaire », « par Airtel Money » : une marque garde ses majuscules. */
function paidWith(method: string | null | undefined): string {
  const text = String(method ?? "").trim();
  if (!text) return "";
  if (/^esp[èe]ces?$/i.test(text)) return " en espèces";
  return ` par ${/^(Virement|Chèque|Carte|Prélèvement)/i.test(text) ? text.toLowerCase() : text}`;
}

/** Phrase de la page Clients : qui doit de l'argent, et combien. */
export function clientsHeadline(facts: { total: number; due: number; overdue: number; amount: number }): string {
  const { total, due, overdue, amount } = facts;
  if (total === 0) return "Vos clients et ce qu'ils vous doivent s'afficheront ici.";
  if (due === 0) return "Aucun client ne vous doit d'argent.";
  const who = `${capitalize(countInWords(due, "m"))} ${due > 1 ? "clients vous doivent" : "client vous doit"} ${formatNumberOnly(amount)} FCFA`;
  if (overdue === 0) return `${who}, rien n'est en retard.`;
  return due === 1 ? `${who}, l'échéance est dépassée.` : `${who}, ${countInWords(overdue, "m")} ${overdue > 1 ? "sont" : "est"} en retard.`;
}
