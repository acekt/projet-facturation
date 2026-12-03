/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : aides communes (création de documents par les VRAIES actions).
 */
import db from '@/lib/db';
import { createService } from '@/app/actions/service.actions';
import { createInvoice } from '@/app/actions/invoice.actions';
import { ACTORS, actAs, type IAuditActor } from '../harness/fixtures';

export type InvoiceInput = Parameters<typeof createInvoice>[0];
export const CLIENT_A1 = { clientId: 'audit08-client-a1', clientName: 'Client A1 (fictif)' };
export const CLIENT_B1 = { clientId: 'audit08-client-b1', clientName: 'Client B1 MARQUEUR-B-CONFIDENTIEL' };

export async function trackedService(name: string, stock: number, price = 10_000): Promise<string> {
  await actAs(ACTORS.adminA);
  const r = await createService({ name, category: 'Marchandises', unitPrice: price, trackStock: 1, stockQuantity: stock, minStockAlert: 1 } as Parameters<typeof createService>[0]);
  if (!r.success) throw new Error(r.error);
  return r.data.id;
}

export function invoiceInput(items: InvoiceInput['items'], extra: Partial<InvoiceInput> = {}): InvoiceInput {
  return { ...CLIENT_A1, date: '2026-11-19', dueDate: '2026-12-19', discount: 0, items, ...extra } as InvoiceInput;
}

export async function newInvoice(actor: IAuditActor, items: InvoiceInput['items'], extra: Partial<InvoiceInput> = {}): Promise<{ id: string; number: string; total: number; status: string }> {
  await actAs(actor);
  const r = await createInvoice(invoiceInput(items, extra));
  if (!r.success) throw new Error(`createInvoice : ${r.error}`);
  const row = db.prepare('SELECT id, number, total, status FROM invoices WHERE id = ?').get((r.data as { id: string }).id) as { id: string; number: string; total: number; status: string };
  return row;
}

export const stockOf = (id: string) => (db.prepare('SELECT stockQuantity FROM services WHERE id = ?').get(id) as { stockQuantity: number }).stockQuantity;
export const invoiceRow = (id: string) =>
  db.prepare('SELECT number, status, total, deletedAt, tenant_id FROM invoices WHERE id = ?').get(id) as { number: string; status: string; total: number; deletedAt: string | null; tenant_id: string };
