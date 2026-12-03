/**
 * EXPÉRIENCE DE PREFLIGHT — Mission 06, P0-2.
 * Vérifie si une LECTURE (InvoiceRepository.findAll, code réel de l'arbre de travail) écrit
 * dans la base, sur une base TEMPORAIRE contenant deux tenants.
 */
import { describe, it, expect, afterAll, vi } from 'vitest';
import fs from 'fs';
import path from 'path';
import { createInstallation, workDir } from './harness';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__pfDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});

const results: Record<string, unknown> = { date: new Date().toISOString() };
afterAll(() => {
  fs.writeFileSync(path.join(process.env.PREFLIGHT_DIR as string, 'results-p0-2-read.json'), JSON.stringify(results, null, 2));
});

describe('Preflight 06 — P0-2 : effets de bord des lectures de factures', () => {
  it('findAll (tenant 1) sur une base contenant des factures sans ligne dans deux tenants', async () => {
    const T1 = 'aaaaaaaa-0000-4000-a000-0000000000t1'.replace('t1', '01');
    const T2 = 'aaaaaaaa-0000-4000-a000-000000000002';
    const A1 = 'a1000000-0000-4000-8000-0000000000a1';
    const db = await createInstallation(workDir('p0-2-lecture'), 'installation-lecture', T1, A1);
    db.prepare(`INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
                VALUES ('a2000000-0000-4000-8000-0000000000a2', 'admin2', 'admin2@test.local', 'x', 'Admin 2', 'admin', 1, 0, '2026-11-01', ?)`).run(T2);
    const client = db.prepare(`INSERT INTO clients (id, name, status, createdAt, created_by, tenant_id) VALUES (?, ?, 'active', '2026-11-01', ?, ?)`);
    client.run('c1000000-0000-4000-8000-000000000001', 'Client T1', A1, T1);
    client.run('c2000000-0000-4000-8000-000000000002', 'Client T2', 'a2000000-0000-4000-8000-0000000000a2', T2);
    db.prepare(`INSERT INTO quotes (id, number, clientId, clientName, date, subtotal, total, status, createdAt, created_by, tenant_id)
                VALUES ('d1000000-0000-4000-8000-000000000001', 'DEV-001/PA/2026', 'c1000000-0000-4000-8000-000000000001', 'Client T1', '2026-11-01', 90000, 90000, 'CONVERTI', '2026-11-01', ?, ?)`).run(A1, T1);
    db.prepare(`INSERT INTO quote_items (id, quoteId, description, quantity, unitPrice, total, tenant_id)
                VALUES ('d1000000-0000-4000-8000-0000000000q1', 'd1000000-0000-4000-8000-000000000001', 'Ligne du devis', 3, 30000, 90000, ?)`).run(T1);
    const inv = db.prepare(`INSERT INTO invoices (id, number, quoteId, clientId, clientName, date, subtotal, discount, taxBase, total, status, subject, createdAt, created_by, tenant_id)
                            VALUES (?, ?, ?, ?, 'Client', '2026-11-10', ?, 0, ?, ?, 'UNPAID', ?, '2026-11-10', ?, ?)`);
    inv.run('f1000000-0000-4000-8000-000000000001', 'FAC-001/PA/2026', null, 'c1000000-0000-4000-8000-000000000001', 100000, 100000, 100000, 'Sans ligne, sans devis', A1, T1);
    inv.run('f1000000-0000-4000-8000-000000000002', 'FAC-002/PA/2026', 'd1000000-0000-4000-8000-000000000001', 'c1000000-0000-4000-8000-000000000001', 90000, 90000, 90000, 'Sans ligne, issue d’un devis', A1, T1);
    inv.run('f2000000-0000-4000-8000-000000000003', 'FAC-001/ZZ/2026', null, 'c2000000-0000-4000-8000-000000000002', 55000, 55000, 55000, 'Facture d’un AUTRE tenant, sans ligne', 'a2000000-0000-4000-8000-0000000000a2', T2);
    inv.run('f1000000-0000-4000-8000-000000000004', 'FAC-003/PA/2026', null, 'c1000000-0000-4000-8000-000000000001', 40000, 40000, 40000, 'Normale', A1, T1);
    db.prepare(`INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id) VALUES ('f1000000-0000-4000-8000-0000000000l4', 'f1000000-0000-4000-8000-000000000004', 'Ligne normale', 1, 40000, 40000, ?)`).run(T1);

    const snap = () => ({
      changementsSqlite: (db.prepare('SELECT total_changes() n').get() as any).n,
      lignes: db.prepare("SELECT invoiceId, description, quantity, unitPrice, total, tenant_id FROM invoice_items ORDER BY invoiceId, description").all(),
      factures: db.prepare('SELECT id, total, status FROM invoices ORDER BY id').all(),
    });
    const avant = snap();
    const { InvoiceRepository } = await import('@/lib/repositories/InvoiceRepository');
    const lecture = InvoiceRepository.findAll(A1, 'admin', T1);
    const apres = snap();
    const lecture2 = InvoiceRepository.findAll(A1, 'admin', T1);
    const apres2 = snap();
    results.lecture = {
      changementsPendantLecture1: apres.changementsSqlite - avant.changementsSqlite,
      changementsPendantLecture2: apres2.changementsSqlite - apres.changementsSqlite,
      lignesAvant: avant.lignes.length,
      lignesApres: apres.lignes.length,
      lignesAjoutees: (apres.lignes as any[]).filter((l) => !(avant.lignes as any[]).some((x) => x.invoiceId === l.invoiceId && x.description === l.description)),
      facturesInchangees: JSON.stringify(avant.factures) === JSON.stringify(apres.factures),
      facturesRenduesParLaLecture: lecture.length,
      secondeLectureRendue: lecture2.length,
    };
    console.log('[P0-2]', JSON.stringify(results.lecture));
    db.close();
    expect(lecture.length).toBeGreaterThan(0);
  });
});
