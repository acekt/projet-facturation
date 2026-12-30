import type { BreakGlassKind } from "@/lib/breakGlass";
import { formatDate, formatFcfa, localDay } from "@/lib/format";
import { paymentMethodLabel } from "@/lib/kpi/rules";
import { documentStatusLabel } from "@/lib/labels";

/**
 * Documents lus pendant un accès support (ADR-0105) : les lignes brutes de la base deviennent des textes prêts à afficher.
 * Tout est écrit par le serveur, la page n'a plus rien à calculer.
 */

export type DocumentStateKey = "draft" | "cancelled" | "paid" | "partial" | "overdue" | "unpaid" | "waiting" | "sent" | "converted" | "refused" | "expired" | "active" | "inactive" | "other";
export interface DocumentState { key: DocumentStateKey; label: string }

const KEYS: Record<string, DocumentStateKey> = {
  Brouillon: "draft", Annulée: "cancelled", Soldée: "paid", Partielle: "partial", "Non payée": "unpaid", "En attente": "waiting", Envoyé: "sent",
  Converti: "converted", Refusé: "refused", Expiré: "expired", Actif: "active", Inactif: "inactive",
};

type Row = Record<string, unknown>;

/** État du document, avec le retard ou l'expiration calculés depuis la date, comme sur le poste. */
export function documentState(kind: BreakGlassKind, row: Row, today: string = localDay()): DocumentState {
  const label = documentStatusLabel(kind, row.status);
  const key = KEYS[label] ?? "other";
  const before = (value: unknown) => Boolean(value) && localDay(value as string) < today;
  if (kind === "invoices" && (key === "unpaid" || key === "partial") && before(row.due_date)) {
    return { key: "overdue", label: key === "partial" ? "Partielle, en retard" : "En retard" };
  }
  if (kind === "quotes" && (key === "waiting" || key === "sent") && before(row.valid_until)) return { key: "expired", label: "Expiré" };
  return { key, label };
}

const isEmpty = (value: unknown) => value === null || value === undefined || value === "";
const text = (value: unknown, fallback = "—") => (isEmpty(value) ? fallback : String(value));
const money = (value: unknown) => (isEmpty(value) ? "—" : formatFcfa(Number(value)));
const quantity = (value: unknown) => (isEmpty(value) ? "—" : Number(value).toLocaleString("fr-FR", { maximumFractionDigits: 3 }));
const day = (value: unknown) => formatDate(value as string | null);

export interface SupportRow {
  id: string;
  /** Client du document, ou nom du client. */
  name: string;
  /** Numéro et objet, ou coordonnées. */
  detail: string;
  day: string;
  amount: string;
  state: DocumentState;
}

export function supportRow(kind: BreakGlassKind, row: Row, today?: string): SupportRow {
  const state = documentState(kind, row, today);
  const id = String(row.id);
  if (kind === "clients") {
    return { id, name: text(row.name, "Client sans nom"), detail: [row.email, row.phone].filter((v) => !isEmpty(v)).join(", ") || "Aucune coordonnée", day: "", amount: "", state };
  }
  return {
    id,
    name: text(row.client_name, "Client non précisé"),
    detail: [text(row.number, "Sans numéro"), row.subject].filter((v) => !isEmpty(v)).join(", "),
    day: day(row.date),
    amount: money(row.total),
    state,
  };
}

export interface SupportDetail {
  title: string;
  state: DocumentState;
  facts: Array<[label: string, value: string]>;
  /** Absent pour un client. */
  document?: {
    lines: Array<{ label: string; calculation: string; total: string }>;
    totals: Array<[label: string, value: string]>;
    total: string;
    /** Absent pour un devis. */
    payments?: Array<{ label: string; amount: string }>;
  };
}

export function supportDetail(kind: BreakGlassKind, doc: Row, today?: string): SupportDetail {
  const state = documentState(kind, doc, today);
  if (kind === "clients") {
    return {
      title: text(doc.name, "Client sans nom"),
      state,
      facts: [
        ["E-mail", text(doc.email)],
        ["Téléphone", text(doc.phone)],
        ["Adresse", text(doc.address)],
        ["Factures", text(doc.invoices_count)],
        ["Devis", text(doc.quotes_count)],
      ],
    };
  }
  const invoice = kind === "invoices";
  const list = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
  const taxes = Number(doc.tps_amount || 0) + Number(doc.tva_amount || 0) + Number(doc.css_amount || 0);
  return {
    title: `${invoice ? "Facture" : "Devis"} ${text(doc.number, "sans numéro")}`,
    state,
    facts: [
      ["Client", text(doc.client_name)],
      ["Date", day(doc.date)],
      invoice ? ["Échéance", day(doc.due_date)] : ["Valable jusqu'au", day(doc.valid_until)],
      ...(isEmpty(doc.subject) ? [] : [["Objet", String(doc.subject)] as [string, string]]),
    ],
    document: {
      lines: list(doc.items).map((item) => ({
        label: text(item.description, "Ligne sans désignation"),
        calculation: `${quantity(item.quantity)} × ${money(item.unit_price)}`,
        total: money(item.total),
      })),
      totals: [
        ["Sous-total", money(doc.subtotal)],
        ...(Number(doc.discount || 0) ? [["Remise", money(doc.discount)] as [string, string]] : []),
        ["Taxes (CSS, TPS, TVA)", money(taxes)],
      ],
      total: money(doc.total),
      payments: invoice
        ? list(doc.payments).map((p) => ({
            label: `${day(p.date)}, ${paymentMethodLabel(p.method as string | null)}${isEmpty(p.reference) ? "" : ` (réf. ${String(p.reference)})`}`,
            amount: money(p.amount),
          }))
        : undefined,
    },
  };
}
