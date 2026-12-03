/**
 * Mission 06 (P0-2) — la lecture de la liste des factures n'écrit RIEN, dans aucun tenant,
 * et les factures sans ligne sont seulement signalées (détection en lecture seule).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type Database from 'better-sqlite3';
import { createInstallation, makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__integrityDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});

const T1 = 'aaaaaaaa-0000-4000-a000-000000000001';
const T2 = 'aaaaaaaa-0000-4000-a000-000000000002';
const A1 = 'a1000000-0000-4000-8000-0000000000a1';
const A2 = 'a2000000-0000-4000-8000-0000000000a2';

describe('Mission 06 — lectures de factures sans effet de bord', () => {
  let db: Database.Database;

  beforeEach(async () => {
    db = await createInstallation(makeWorkDir('lecture'), 'installation-lecture', T1, A1);
    db.prepare(`INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
                VALUES (?, 'admin2', 'admin2@test.local', 'x', 'Admin 2', 'admin', 1, 0, '2026-11-01', ?)`).run(A2, T2);
    const client = db.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, ?, 'active', '2026-11-01', ?, ?)`);
    client.run('c1000000-0000-4000-8000-000000000001', 'Client T1', A1, T1);
    client.run('c2000000-0000-4000-8000-000000000002', 'Client T2', A2, T2);
    db.prepare(`INSERT INTO quotes (id, number, clientId, clientName, date, subtotal, total, status, createdAt, created_by, tenant_id)
                VALUES ('d1000000-0000-4000-8000-000000000001', 'DEV-001/PA/2026', 'c1000000-0000-4000-8000-000000000001', 'Client T1', '2026-11-01', 90000, 90000, 'CONVERTI', '2026-11-01', ?, ?)`).run(A1, T1);
    db.prepare(`INSERT INTO quote_items (id, quoteId, description, quantity, unitPrice, total, tenant_id)
                VALUES ('d1000000-0000-4000-8000-0000000000e1', 'd1000000-0000-4000-8000-000000000001', 'Ligne du devis', 3, 30000, 90000, ?)`).run(T1);
    const inv = db.prepare(`INSERT INTO invoices (id, number, quoteId, clientId, clientName, date, subtotal, discount, taxBase, total, status, subject, createdAt, created_by, tenant_id)
                            VALUES (?, ?, ?, ?, 'Client', '2026-11-10', ?, 0, ?, ?, 'UNPAID', 'Objet', '2026-11-10', ?, ?)`);
    inv.run('f1000000-0000-4000-8000-000000000001', 'FAC-001/PA/2026', null, 'c1000000-0000-4000-8000-000000000001', 100000, 100000, 100000, A1, T1);
    inv.run('f1000000-0000-4000-8000-000000000002', 'FAC-002/PA/2026', 'd1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 90000, 90000, 90000, A1, T1);
    inv.run('f2000000-0000-4000-8000-000000000003', 'FAC-001/ZZ/2026', null, 'c2000000-0000-4000-8000-000000000002', 55000, 55000, 55000, A2, T2);
    inv.run('f1000000-0000-4000-8000-000000000004', 'FAC-003/PA/2026', null, 'c1000000-0000-4000-8000-000000000001', 40000, 40000, 40000, A1, T1);
    db.prepare(`INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id)
                VALUES ('f1000000-0000-4000-8000-0000000000e4', 'f1000000-0000-4000-8000-000000000004', 'Ligne normale', 1, 40000, 40000, ?)`).run(T1);
  });

  afterEach(() => db?.close());

  const state = () => ({
    changes: (db.prepare('SELECT total_changes() n').get() as { n: number }).n,
    lines: db.prepare('SELECT id, invoiceId, description, quantity, unitPrice, total, tenant_id FROM invoice_items ORDER BY id').all(),
    invoices: db.prepare('SELECT * FROM invoices ORDER BY id').all(),
  });

  it('findAll (tenant 1, deux lectures) : zéro écriture, lignes et factures identiques dans les deux tenants', async () => {
    const { InvoiceRepository } = await import('@/lib/repositories/InvoiceRepository');
    const before = state();
    const first = InvoiceRepository.findAll(A1, 'admin', T1);
    const second = InvoiceRepository.findAll(A1, 'admin', T1);
    const after = state();
    expect(after.changes).toBe(before.changes);
    expect(after.lines).toEqual(before.lines);
    expect(after.invoices).toEqual(before.invoices);
    expect(first.map((i) => i.id).sort()).toEqual(['f1000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000004']);
    expect(second).toHaveLength(3);
    // La facture sans ligne est rendue telle quelle (aucune ligne inventée)
    const empty = first.find((i) => i.id === 'f1000000-0000-4000-8000-000000000001');
    expect(JSON.parse(String(empty?.items ?? '[]'))).toEqual([]);
  });

  it('détection en lecture seule : liste les factures sans ligne du seul tenant demandé', async () => {
    const { InvoiceRepository } = await import('@/lib/repositories/InvoiceRepository');
    const before = state();
    const found = InvoiceRepository.findInvoicesWithoutLines(T1);
    expect(found.map((f) => f.number).sort()).toEqual(['FAC-001/PA/2026', 'FAC-002/PA/2026']);
    expect(found.find((f) => f.number === 'FAC-002/PA/2026')?.quoteLines).toBe(1);
    expect(state().changes).toBe(before.changes);
  });
});
