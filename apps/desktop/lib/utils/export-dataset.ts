import type { Client, CreditNote, Invoice, Quote, Service } from "@/lib/store";
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository";
import { getLocalTodayIso } from "@/lib/utils";
import { matchesAuditAction } from "@/lib/utils/audit-view";
import { formatAuditAction, formatAuditAuthor, formatAuditDateTimeFr, formatAuditDetails, formatAuditEntity } from "@/lib/utils/auditFormatter";
import { buildClientBalances, EMPTY_CLIENT_BALANCE } from "@/lib/utils/client-balance";
import { buildCreditedInvoiceInfo, displayCreditNoteReason, getCreditNoteNatureInfo, getEffectiveCreditNoteCategory } from "@/lib/utils/credit-note-status";
import { parseTimestamp } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { invoiceStatusLabel, matchesInvoiceStatus, matchesQuoteStatus, quoteStatusLabel } from "@/lib/utils/document-status";
import { formatExcelDateFr, resolveCreditNoteInvoiceNumber, type ExcelColumnDef } from "@/lib/utils/excel-export";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { addDaysIso } from "@/lib/utils/iso-date";
import { cleanLedgerText } from "@/lib/utils/ledger";
import { getStockItemName, getStockLevel, getStockQuantity, getStockThreshold, getStockValue, type StockItemLike } from "@/lib/utils/stock-item";
import { documentDiscount, documentNetHT, type TaxableDocument } from "@/lib/utils/tax-rate";
import { compareText } from "@/lib/utils/text";

/**
 * Contenu d'un export (ADR-0106). Les mêmes colonnes et les mêmes lignes servent au classeur Excel et au CSV.
 * Avant, chaque format avait sa propre définition : le CSV des clients n'avait pas le montant facturé, l'Excel des
 * avoirs n'avait pas le statut, et les filtres suivaient d'autres règles que les pages.
 */
export type ExportScope = "invoices" | "quotes" | "credit-notes" | "clients" | "services" | "stock" | "ledger" | "audit";

type CellValue = string | number | null;
export type ExportRow = Record<string, CellValue>;

export interface ExportDataset {
  title: string;
  sheetName: string;
  /** Nom du fichier, sans date ni extension. */
  filename: string;
  columns: ExcelColumnDef[];
  rows: ExportRow[];
  totalsRow?: ExportRow;
  /** Montant affiché dans la fenêtre avant l'export : le même que celui de la ligne de total. */
  total?: { label: string; amount: number };
}

/** Journal d'audit tel que renvoyé par le serveur. */
export interface AuditLogRow {
  action: string;
  entityType: string;
  details: unknown;
  createdAt: string;
  userName?: string | null;
}

export type StockCatalogRow = StockItemLike & {
  id: string;
  category?: string | null;
  unit?: string | null;
};

export interface ExportSources {
  invoices: Invoice[];
  quotes: Quote[];
  creditNotes: CreditNote[];
  clients: Client[];
  services: Service[];
  stock: StockCatalogRow[];
  ledger: LedgerEntry[];
  audit: AuditLogRow[];
}

/** Bornes comprises ; une borne vide n'est pas appliquée. */
export interface ExportBounds {
  start?: string;
  end?: string;
}

export interface ExportFilters {
  status: string;
  bounds: ExportBounds | null;
}

/** « 30d » et « quarter » sont relatifs à aujourd'hui, « year:2026 » est une année entière. */
export type ExportPeriod = "all" | "30d" | "quarter" | "custom" | `year:${string}`;

export function resolveExportBounds(period: ExportPeriod, custom: ExportBounds, todayIso: string = getLocalTodayIso()): ExportBounds | null {
  if (period === "all") return null;
  if (period === "custom") return custom;
  if (period === "30d") return { start: addDaysIso(todayIso, -29), end: todayIso };
  if (period === "quarter") {
    const [year, month] = todayIso.split("-").map(Number);
    const first = Math.floor((month - 1) / 3) * 3 + 1;
    const start = `${year}-${String(first).padStart(2, "0")}-01`;
    const next = first === 10 ? `${year + 1}-01-01` : `${year}-${String(first + 3).padStart(2, "0")}-01`;
    return { start, end: addDaysIso(next, -1) };
  }
  const year = period.slice(5);
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

export function exportBoundsError(period: ExportPeriod, custom: ExportBounds): string | null {
  if (period !== "custom") return null;
  if (!custom.start && !custom.end) return "Choisissez une date de début ou une date de fin.";
  if (custom.start && custom.end && custom.start > custom.end) return "La date de fin précède la date de début.";
  return null;
}

function inBounds(day: string, bounds: ExportBounds | null): boolean {
  if (!bounds) return true;
  // Une ligne sans date ne peut pas appartenir à une période.
  if (!day) return false;
  return (!bounds.start || day >= bounds.start) && (!bounds.end || day <= bounds.end);
}

const day = (value: string | null | undefined) => String(value ?? "").slice(0, 10);
const money = (value: number | null | undefined) => Math.round(Number(value) || 0);
const text = (value: string | null | undefined) => value?.trim() || "—";
const byDateDesc = <T extends { date?: string | null }>(a: T, b: T) => day(b.date).localeCompare(day(a.date));

function sum(rows: ExportRow[], keys: string[]): ExportRow {
  return Object.fromEntries(keys.map((key) => [key, rows.reduce((total, row) => total + (Number(row[key]) || 0), 0)]));
}

const col = (header: string, key: string, width: number, type: ExcelColumnDef["type"] = "string"): ExcelColumnDef => ({
  header,
  key,
  width,
  type,
  align: type === "currency" || type === "number" ? "right" : type === "date" ? "center" : "left",
});

// Pas de taux dans les en-têtes : chaque document garde le taux en vigueur à son émission.
const TAX_COLUMNS = [col("CSS", "css", 105, "currency"), col("TPS", "tps", 105, "currency"), col("TVA", "tva", 115, "currency")];

const DOCUMENT_COLUMNS = [
  col("Brut HT", "gross", 125, "currency"),
  col("Remise", "discount", 110, "currency"),
  col("Net HT", "net", 125, "currency"),
  ...TAX_COLUMNS,
  col("Total TTC", "total", 140, "currency"),
];
const DOCUMENT_AMOUNTS = ["gross", "discount", "net", "css", "tps", "tva", "total"];

function documentAmounts(doc: TaxableDocument) {
  return {
    gross: money(doc.subtotal),
    discount: documentDiscount(doc),
    net: documentNetHT(doc),
    css: money(doc.cssAmount),
    tps: money(doc.tpsAmount),
    tva: money(doc.tvaAmount),
    total: money(doc.total),
  };
}

/**
 * Total des seules lignes qui comptent en comptabilité. Un brouillon n'est pas facturé et un document annulé ne
 * l'est plus : ils restent dans la liste, mais pas dans le total, et l'intitulé le dit. Si l'on n'exporte que des
 * brouillons ou des annulés, on les additionne.
 */
function documentTotals(rows: ExportRow[], counted: boolean[], keys: string[], excludedLabel: string) {
  const kept = rows.filter((_, i) => counted[i]);
  const partial = kept.length > 0 && kept.length < rows.length;
  const totals = sum(kept.length > 0 ? kept : rows, keys);
  return { label: partial ? `Total (hors ${excludedLabel})` : "Total", totals };
}

function buildInvoices({ invoices, creditNotes }: ExportSources, { status, bounds }: ExportFilters): ExportDataset {
  const list = invoices
    .filter((inv) => !inv.deletedAt && inBounds(day(inv.date), bounds))
    .map((inv) => ({ inv, summary: getInvoicePaymentSummary(inv, creditNotes) }))
    .filter(({ summary }) => matchesInvoiceStatus(summary, status))
    .sort((a, b) => byDateDesc(a.inv, b.inv));
  const rows = list.map(({ inv, summary }) => ({
    number: displayDocumentNumber(inv.number),
    client: text(inv.clientName),
    date: day(inv.date),
    due: day(inv.dueDate),
    ...documentAmounts(inv),
    paid: money(summary.paid),
    credited: money(summary.credited),
    remaining: summary.kind === "draft" ? 0 : money(summary.remaining),
    status: invoiceStatusLabel(summary),
  }));
  const counted = list.map(({ summary }) => summary.kind !== "draft" && summary.kind !== "cancelled");
  const { label, totals } = documentTotals(rows, counted, [...DOCUMENT_AMOUNTS, "paid", "credited", "remaining"], "brouillons et annulées");
  return {
    title: "FACTURES CLIENTS",
    sheetName: "Factures",
    filename: "factures",
    columns: [
      col("Numéro", "number", 140),
      col("Client", "client", 200),
      col("Date", "date", 100, "date"),
      col("Échéance", "due", 100, "date"),
      ...DOCUMENT_COLUMNS,
      col("Payé", "paid", 125, "currency"),
      col("Avoirs déduits", "credited", 125, "currency"),
      col("Reste à payer", "remaining", 130, "currency"),
      col("Statut", "status", 150),
    ],
    rows,
    totalsRow: { number: label, ...totals },
    total: { label: `${label} TTC`, amount: Number(totals.total) },
  };
}

function buildQuotes({ quotes }: ExportSources, { status, bounds }: ExportFilters): ExportDataset {
  const list = quotes
    .filter((q) => !q.deletedAt && inBounds(day(q.date), bounds) && matchesQuoteStatus(q, status))
    .sort(byDateDesc);
  const rows = list.map((q) => ({
    number: displayDocumentNumber(q.number),
    client: text(q.clientName),
    subject: text(q.subject),
    date: day(q.date),
    valid: day(q.validUntil),
    ...documentAmounts(q),
    status: quoteStatusLabel(q),
  }));
  const totals = sum(rows, DOCUMENT_AMOUNTS);
  return {
    title: "DEVIS",
    sheetName: "Devis",
    filename: "devis",
    columns: [
      col("Numéro", "number", 140),
      col("Client", "client", 200),
      col("Objet", "subject", 200),
      col("Date", "date", 100, "date"),
      col("Valable jusqu'au", "valid", 115, "date"),
      ...DOCUMENT_COLUMNS,
      col("Statut", "status", 120),
    ],
    rows,
    totalsRow: { number: "Total", ...totals },
    total: { label: "Total TTC", amount: Number(totals.total) },
  };
}

function buildCreditNotes({ creditNotes, invoices }: ExportSources, { status, bounds }: ExportFilters): ExportDataset {
  const infoById = buildCreditedInvoiceInfo(invoices, creditNotes);
  const list = creditNotes
    .filter((note) => !note.deletedAt && inBounds(day(note.date || note.createdAt), bounds))
    .map((note) => {
      const info = infoById.get(note.invoiceId) ?? null;
      return { note, category: getEffectiveCreditNoteCategory(note, info), label: getCreditNoteNatureInfo(note, info).label };
    })
    .filter(({ category }) => status === "all" || category === status)
    .sort((a, b) => byDateDesc(a.note, b.note));
  const rows = list.map(({ note, label }) => ({
    number: displayDocumentNumber(note.number),
    invoice: displayDocumentNumber(resolveCreditNoteInvoiceNumber(note, invoices)),
    client: text(note.clientName),
    date: day(note.date || note.createdAt),
    reason: text(cleanLedgerText(displayCreditNoteReason(note.reason))),
    ...documentAmounts(note),
    status: label,
  }));
  const { label, totals } = documentTotals(rows, list.map(({ category }) => category !== "cancelled"), DOCUMENT_AMOUNTS, "avoirs annulés");
  return {
    title: "AVOIRS CLIENTS",
    sheetName: "Avoirs",
    filename: "avoirs",
    columns: [
      col("Numéro", "number", 135),
      col("Facture liée", "invoice", 145),
      col("Client", "client", 195),
      col("Date", "date", 100, "date"),
      col("Motif", "reason", 240),
      ...DOCUMENT_COLUMNS,
      col("Statut", "status", 170),
    ],
    rows,
    totalsRow: { number: label, ...totals },
    total: { label: `${label} TTC`, amount: Number(totals.total) },
  };
}

function buildClients({ clients, invoices, creditNotes }: ExportSources): ExportDataset {
  const balances = buildClientBalances(invoices, creditNotes);
  const rows = clients
    .filter((client) => !client.deletedAt)
    .sort((a, b) => compareText(a.name, b.name))
    .map((client) => {
      const balance = balances.get(client.id) ?? EMPTY_CLIENT_BALANCE;
      return {
        name: text(client.name),
        email: text(client.email),
        phone: text(client.phone),
        address: text(client.address),
        nif: text(client.nif),
        rccm: text(client.rccm),
        invoiceCount: balance.invoiceCount,
        invoiced: balance.invoiced,
        paid: balance.paid,
        remaining: balance.remaining,
        credit: balance.credit,
      };
    });
  const totals = sum(rows, ["invoiceCount", "invoiced", "paid", "remaining", "credit"]);
  return {
    title: "CLIENTS",
    sheetName: "Clients",
    filename: "clients",
    columns: [
      col("Nom ou raison sociale", "name", 220),
      col("E-mail", "email", 190),
      col("Téléphone", "phone", 135),
      col("Adresse", "address", 230),
      col("NIF", "nif", 130),
      col("RCCM", "rccm", 145),
      col("Factures émises", "invoiceCount", 110, "number"),
      col("Facturé TTC (avoirs déduits)", "invoiced", 175, "currency"),
      col("Payé", "paid", 130, "currency"),
      col("Reste à payer", "remaining", 130, "currency"),
      col("Crédit du client", "credit", 130, "currency"),
    ],
    rows,
    totalsRow: { name: "Total", ...totals },
  };
}

function buildServices({ services }: ExportSources): ExportDataset {
  const rows = services
    .filter((service) => !(service as { deletedAt?: string | null }).deletedAt)
    .sort((a, b) => compareText(a.name, b.name))
    .map((service) => {
      const tracked = Boolean(service.trackStock);
      return {
        name: text(service.name),
        category: service.category?.trim() || "Non classé",
        price: money(service.unitPrice),
        item: tracked ? getStockItemName(service) : "Non suivi",
        // Un service sans suivi n'a pas de quantité : un « 0 » se lisait comme une rupture.
        quantity: tracked ? getStockQuantity(service) : null,
        unit: tracked ? service.unit?.trim() || "Unité" : "—",
        description: text(service.description),
      };
    });
  return {
    title: "SERVICES",
    sheetName: "Services",
    filename: "services",
    columns: [
      col("Service", "name", 230),
      col("Catégorie", "category", 150),
      col("Prix unitaire HT", "price", 145, "currency"),
      col("Article en stock", "item", 180),
      col("Quantité en stock", "quantity", 115, "number"),
      col("Unité", "unit", 90),
      col("Description", "description", 250),
    ],
    rows,
  };
}

const STOCK_LABELS = { in_stock: "En stock", low_stock: "Stock faible", out_of_stock: "En rupture" } as const;

function buildStock({ stock }: ExportSources, { status }: ExportFilters): ExportDataset {
  const rows = stock
    .filter((item) => status === "all" || getStockLevel(item) === status)
    .map((item) => ({
      item: getStockItemName(item),
      service: text(item.name),
      category: item.category?.trim() || "Non classé",
      quantity: getStockQuantity(item),
      threshold: getStockThreshold(item),
      unit: item.unit?.trim() || "Unité",
      price: money(item.unitPrice),
      value: getStockValue(item),
      status: STOCK_LABELS[getStockLevel(item)],
    }))
    .sort((a, b) => compareText(a.item, b.item));
  const value = Number(sum(rows, ["value"]).value);
  return {
    title: "ÉTAT DU STOCK",
    sheetName: "Stock",
    filename: "stock",
    columns: [
      col("Article", "item", 210),
      col("Service lié", "service", 220),
      col("Catégorie", "category", 140),
      col("Quantité", "quantity", 100, "number"),
      col("Seuil d'alerte", "threshold", 100, "number"),
      col("Unité", "unit", 85),
      col("Prix unitaire HT", "price", 130, "currency"),
      col("Valeur HT", "value", 145, "currency"),
      col("État", "status", 110),
    ],
    rows,
    // Pas de total des quantités : des unités, des lots et des mètres ne s'additionnent pas.
    totalsRow: { item: "Total", value },
    total: { label: "Valeur HT", amount: value },
  };
}

function buildLedger({ ledger }: ExportSources, { status, bounds }: ExportFilters): ExportDataset {
  const rows = ledger
    .filter((entry) => inBounds(day(entry.date), bounds) && (status === "ALL" || entry.type === status))
    .map((entry) => ({
      date: day(entry.date),
      nature: entry.type === "IN" ? "Recette" : "Dépense",
      category: text(entry.category),
      label: text(cleanLedgerText(entry.description)),
      party: text(entry.counterparty),
      method: text(entry.paymentMethod),
      reference: text(cleanLedgerText(entry.reference)),
      income: entry.type === "IN" ? money(entry.amount) : null,
      expense: entry.type === "OUT" ? money(entry.amount) : null,
      author: text(entry.createdByName),
    }));
  const { income, expense } = sum(rows, ["income", "expense"]);
  const balance = Number(income) - Number(expense);
  return {
    title: "LIVRE DES COMPTES",
    sheetName: "Livre des comptes",
    filename: "livre_des_comptes",
    columns: [
      col("Date", "date", 100, "date"),
      col("Nature", "nature", 100),
      col("Catégorie", "category", 165),
      col("Libellé", "label", 250),
      col("Client ou bénéficiaire", "party", 165),
      col("Mode de paiement", "method", 130),
      col("Référence", "reference", 140),
      col("Recettes", "income", 130, "currency"),
      col("Dépenses", "expense", 130, "currency"),
      col("Solde", "balance", 130, "currency"),
      col("Saisi par", "author", 140),
    ],
    rows: withRunningBalance(rows),
    totalsRow: { date: "Total", income, expense, balance },
    total: { label: "Solde", amount: balance },
  };
}

/** Solde cumulé de la période exportée, du plus ancien au plus récent, dans l'ordre d'un livre de caisse. */
function withRunningBalance(rows: ExportRow[]): ExportRow[] {
  let balance = 0;
  return [...rows].reverse().map((row) => {
    balance += (Number(row.income) || 0) - (Number(row.expense) || 0);
    return { ...row, balance };
  });
}

function buildAudit({ audit }: ExportSources, { status, bounds }: ExportFilters): ExportDataset {
  const localDay = (value: string) => {
    const date = parseTimestamp(value);
    return date ? getLocalTodayIso(date) : "";
  };
  const rows = audit
    .filter((log) => inBounds(localDay(log.createdAt), bounds) && matchesAuditAction(log.action, status))
    .map((log) => ({
      date: formatAuditDateTimeFr(log.createdAt),
      user: formatAuditAuthor(log.userName),
      action: formatAuditAction(log.action).label,
      entity: formatAuditEntity(log.entityType),
      details: formatAuditDetails(log.details as string).humanText,
    }));
  return {
    title: "JOURNAL D'AUDIT",
    sheetName: "Journal d'audit",
    filename: "journal_audit",
    columns: [
      col("Date et heure", "date", 155),
      col("Utilisateur", "user", 160),
      col("Action", "action", 150),
      col("Objet", "entity", 140),
      col("Détails", "details", 330),
    ],
    rows,
  };
}

const BUILDERS: Record<ExportScope, (sources: ExportSources, filters: ExportFilters) => ExportDataset> = {
  invoices: buildInvoices,
  quotes: buildQuotes,
  "credit-notes": buildCreditNotes,
  clients: buildClients,
  services: buildServices,
  stock: buildStock,
  ledger: buildLedger,
  audit: buildAudit,
};

export function buildExportDataset(scope: ExportScope, sources: ExportSources, filters: ExportFilters): ExportDataset {
  return BUILDERS[scope](sources, filters);
}

/** Même contenu pour le CSV : dates JJ/MM/AAAA, montants sans séparateur, unité dans l'en-tête. */
export function toCsvTable(dataset: ExportDataset): { headers: string[]; rows: Array<Array<string | number>> } {
  const cell = (column: ExcelColumnDef, value: CellValue | undefined): string | number => {
    if (value === null || value === undefined || value === "") return "";
    return column.type === "date" && /^\d{4}-/.test(String(value)) ? formatExcelDateFr(value) : value;
  };
  const line = (row: ExportRow) => dataset.columns.map((column) => cell(column, row[column.key]));
  return {
    headers: dataset.columns.map((column) => (column.type === "currency" ? `${column.header} (FCFA)` : column.header)),
    rows: [...dataset.rows.map(line), ...(dataset.totalsRow ? [line(dataset.totalsRow)] : [])],
  };
}
