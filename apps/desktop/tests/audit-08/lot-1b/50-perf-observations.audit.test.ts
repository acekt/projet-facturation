/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : PREMIÈRES OBSERVATIONS de performance du cycle commercial (pas le banc de la phase 4).
 * Paliers synthétiques dans l'organisation A, insérés en SQL : M = 2 000 factures, L = 10 000 factures ;
 * chacune avec 2 lignes et 1 paiement. Mesures via les vraies Server Actions (médiane de 5).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import os from 'os';
import crypto from 'crypto';
import db from '@/lib/db';
import { getInvoices, getInvoiceById, createInvoice } from '@/app/actions/invoice.actions';
import { createPayment } from '@/app/actions/payment.actions';
import { ACTORS, TENANT_A, actAs, count, recordEvidence, seedBaseline, timeIt } from '../harness/fixtures';
import { CLIENT_A1, invoiceInput } from './_helpers';

const LOT = 'lot-1b-perf';

function grow(target: number): void {
  const insI = db.prepare(`INSERT INTO invoices (id, number, clientId, clientName, date, dueDate, subtotal, taxBase, total, status, tenant_id, created_by) VALUES (?, ?, ?, ?, '2026-06-01', '2026-07-01', 20000, 20000, 23000, 'PARTIALLY_PAID', ?, ?)`);
  const insL = db.prepare(`INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id) VALUES (?, ?, 'Ligne perf', 1, 10000, 10000, ?)`);
  const insP = db.prepare(`INSERT INTO payments (id, invoiceId, amount, paymentMethod, date, reference, created_by, tenant_id) VALUES (?, ?, 5000, 'Espèces', '2026-06-02', NULL, ?, ?)`);
  db.transaction(() => {
    for (let i = count(`SELECT COUNT(*) AS c FROM invoices WHERE tenant_id = ?`, TENANT_A); i < target; i++) {
      const id = crypto.randomUUID();
      insI.run(id, `PERF-${String(i).padStart(6, '0')}/AU/2026`, CLIENT_A1.clientId, CLIENT_A1.clientName, TENANT_A, ACTORS.userA.id);
      insL.run(crypto.randomUUID(), id, TENANT_A);
      insL.run(crypto.randomUUID(), id, TENANT_A);
      insP.run(crypto.randomUUID(), id, ACTORS.userA.id, TENANT_A);
    }
  })();
}

async function measure(): Promise<Record<string, unknown>> {
  await actAs(ACTORS.userA);
  const list = await getInvoices();
  const sample = db.prepare(`SELECT id FROM invoices WHERE tenant_id = ? LIMIT 1`).get(TENANT_A) as { id: string };
  return {
    factures: count(`SELECT COUNT(*) AS c FROM invoices WHERE tenant_id = ?`, TENANT_A),
    payloadGetInvoicesOctets: JSON.stringify(list).length,
    getInvoices: await timeIt(() => getInvoices()),
    getInvoiceById: await timeIt(() => getInvoiceById(sample.id)),
    createInvoice: await timeIt(() => createInvoice(invoiceInput([{ description: 'Mesure', quantity: 1, unitPrice: 10_000 }]))),
    createPayment: await timeIt(async () => {
      const r = await createInvoice(invoiceInput([{ description: 'À encaisser', quantity: 1, unitPrice: 10_000 }]));
      if (r.success) await createPayment({ invoiceId: (r.data as { id: string }).id, amount: 1_000, paymentMethod: 'Espèces', date: '2026-11-19' } as Parameters<typeof createPayment>[0]);
    }),
  };
}

describe('Lot 1B — premières observations de performance', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('P1B-00 conditions', () => {
    const facts = { memoireLibreMo: Math.round(os.freemem() / 1048576), memoireTotaleMo: Math.round(os.totalmem() / 1048576), node: process.version };
    recordEvidence(LOT, 'P1B-00', facts);
    expect(facts.memoireTotaleMo).toBeGreaterThan(0);
  });

  it('P1B-01 palier M (2 000 factures)', async () => {
    grow(2_000);
    const r = await measure();
    recordEvidence(LOT, 'P1B-01', r);
    expect(r).toHaveProperty('getInvoices');
  });

  it('P1B-02 palier L (10 000 factures)', async () => {
    grow(10_000);
    const r = await measure();
    recordEvidence(LOT, 'P1B-02', r);
    expect(r).toHaveProperty('getInvoices');
  });
});
