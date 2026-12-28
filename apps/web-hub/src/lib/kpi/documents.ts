import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchAll, unwrap } from "@/lib/kpi/fetch-all";
import type { CreditNoteRow, InvoiceRow, PaymentRow, QuoteRow } from "@/lib/kpi/rules";

/** Lecture des documents commerciaux pour les indicateurs du Hub (service role, colonnes utiles seulement). */
const INVOICE_COLUMNS = "id, tenant_id, total, status, date, due_date, created_at, deleted_at";
const PAYMENT_COLUMNS = "id, tenant_id, invoice_id, amount, payment_method, date, created_at, deleted_at";
const CREDIT_NOTE_COLUMNS = "id, tenant_id, invoice_id, total, status, deleted_at";
const QUOTE_COLUMNS = "id, tenant_id, total, status, date, valid_until, created_at, deleted_at";
const ID_CHUNK = 150;

export interface DocumentRows {
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  creditNotes: CreditNoteRow[];
  quotes: QuoteRow[];
}

export async function loadDocuments(supabase: SupabaseClient, tenantId?: string): Promise<DocumentRows> {
  const read = <T>(table: string, columns: string, label: string) =>
    fetchAll<T>(label, (from, to, count) => {
      const query = supabase.from(table).select(columns, count).order("id").range(from, to);
      return tenantId ? query.eq("tenant_id", tenantId) : query;
    });
  const [invoices, payments, creditNotes, quotes] = await Promise.all([
    read<InvoiceRow>("invoices", INVOICE_COLUMNS, "factures"),
    read<PaymentRow>("payments", PAYMENT_COLUMNS, "règlements"),
    read<CreditNoteRow>("credit_notes", CREDIT_NOTE_COLUMNS, "avoirs"),
    read<QuoteRow>("quotes", QUOTE_COLUMNS, "devis"),
  ]);
  return { invoices, payments, creditNotes, quotes };
}

/**
 * Documents datés depuis `sinceDay`, avec les factures (plus anciennes) auxquelles se rapportent les règlements
 * récents : sans elles, un règlement d'une facture annulée serait compté.
 */
export async function loadRecentDocuments(supabase: SupabaseClient, sinceDay: string): Promise<DocumentRows> {
  const since = <T>(table: string, columns: string, label: string) =>
    fetchAll<T>(label, (from, to, count) => supabase.from(table).select(columns, count).gte("date", sinceDay).order("id").range(from, to));
  const [invoices, payments, quotes, creditNotes] = await Promise.all([
    since<InvoiceRow>("invoices", INVOICE_COLUMNS, "factures récentes"),
    since<PaymentRow>("payments", PAYMENT_COLUMNS, "règlements récents"),
    since<QuoteRow>("quotes", QUOTE_COLUMNS, "devis récents"),
    fetchAll<CreditNoteRow>("avoirs", (from, to, count) =>
      supabase.from("credit_notes").select(CREDIT_NOTE_COLUMNS, count).order("id").range(from, to)),
  ]);

  const known = new Set(invoices.map((i) => i.id));
  const missing = [...new Set(payments.map((p) => p.invoice_id).filter((id): id is string => !!id && !known.has(id)))];
  for (let i = 0; i < missing.length; i += ID_CHUNK) {
    const chunk = missing.slice(i, i + ID_CHUNK);
    invoices.push(...(unwrap("factures réglées", await supabase.from("invoices").select(INVOICE_COLUMNS).in("id", chunk)) as InvoiceRow[]));
  }
  return { invoices, payments, creditNotes, quotes };
}
