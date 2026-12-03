/**
 * OUTIL D'AUDIT — Mission 08. Ne fait pas partie de l'application.
 *
 * Jeu de données SYNTHÉTIQUE de référence et pilotage de la session simulée.
 * Aucune donnée réelle : deux organisations fictives (A et B), un `admin` et un `user` par organisation.
 *
 * À importer depuis un fichier de test, APRÈS harness/setup.ts (chargé automatiquement par la configuration).
 */
import bcrypt from 'bcryptjs';
import fs from 'fs';
import path from 'path';
import db from '@/lib/db';
import { signSession } from '@/lib/api/auth';
import type { IAuditHarnessState } from './setup';

export const TENANT_A = 'tenant-audit08-a';
export const TENANT_B = 'tenant-audit08-b';
export const MARKER_B = 'MARQUEUR-B-CONFIDENTIEL';
export const SYNTHETIC_PASSWORD = 'Audit08#Synthetique!';

export interface IAuditActor {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  tenantId: string;
}

export const ACTORS: Readonly<Record<'adminA' | 'userA' | 'adminB' | 'userB', IAuditActor>> = {
  adminA: { id: 'audit08-admin-a', name: 'Admin A (fictif)', email: 'admin-a@audit08.test', role: 'admin', tenantId: TENANT_A },
  userA: { id: 'audit08-user-a', name: 'Opérateur A (fictif)', email: 'user-a@audit08.test', role: 'user', tenantId: TENANT_A },
  adminB: { id: 'audit08-admin-b', name: 'Admin B (fictif)', email: 'admin-b@audit08.test', role: 'admin', tenantId: TENANT_B },
  userB: { id: 'audit08-user-b', name: 'Opérateur B (fictif)', email: 'user-b@audit08.test', role: 'user', tenantId: TENANT_B },
};

export function harness(): IAuditHarnessState {
  const state = (globalThis as unknown as { __audit08?: IAuditHarnessState }).__audit08;
  if (!state) throw new Error('[audit-08] harness/setup.ts non chargé : lancer avec tests/audit-08/vitest.audit-08.config.ts');
  return state;
}

/** Données de référence : paramètres (singleton local id=1), 4 utilisateurs, 1 client et 1 écriture IN par organisation. */
export async function seedBaseline(): Promise<void> {
  const hash = await bcrypt.hash(SYNTHETIC_PASSWORD, 4);
  const seed = db.transaction(() => {
    db.prepare(
      `INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode)
       VALUES (1, 'Société Audit 08 (fictive)', 18, 9.5, 1, 'FAC', 'DEV', 'AU')`,
    ).run();

    const insUser = db.prepare(
      `INSERT INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
       VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`,
    );
    for (const a of Object.values(ACTORS)) {
      insUser.run(a.id, a.email, a.email, hash, a.name, a.role, '2026-01-01 08:00:00', a.tenantId);
    }

    const insClient = db.prepare(
      `INSERT INTO clients (id, name, email, phone, status, tenant_id, created_by) VALUES (?, ?, ?, ?, 'active', ?, ?)`,
    );
    insClient.run('audit08-client-a1', 'Client A1 (fictif)', 'client-a1@audit08.test', '+241 00 00 00 01', TENANT_A, ACTORS.adminA.id);
    insClient.run('audit08-client-b1', `Client B1 ${MARKER_B}`, 'client-b1@audit08.test', '+241 00 00 00 02', TENANT_B, ACTORS.adminB.id);

    // Une écriture IN du mois par organisation (prérequis connu du harnais desktop, cf. mission 03).
    const insLedger = db.prepare(
      `INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, created_by)
       VALUES (?, ?, date('now'), 'IN', 'Ventes', ?, ?, ?)`,
    );
    insLedger.run('audit08-ledger-a-in', TENANT_A, 'Encaissement A (fictif)', 100000, ACTORS.adminA.id);
    insLedger.run('audit08-ledger-b-in', TENANT_B, `Encaissement ${MARKER_B}`, 900000, ACTORS.adminB.id);
  });
  seed();
}

/** Ouvre une session signée pour l'acteur, ou supprime la session (`null` = anonyme). */
export async function actAs(actor: IAuditActor | null, overrides: { exp?: number; tenantId?: string; role?: string } = {}): Promise<void> {
  const { jar } = harness();
  if (!actor) {
    jar.delete('auth_session');
    return;
  }
  const payload = {
    userId: actor.id,
    name: actor.name,
    username: actor.email,
    role: overrides.role ?? actor.role,
    tenantId: overrides.tenantId ?? actor.tenantId,
    exp: overrides.exp ?? Date.now() + 3_600_000,
  };
  jar.set('auth_session', await signSession(Buffer.from(JSON.stringify(payload)).toString('base64')));
}

/** Nombre de lignes renvoyé par une requête `SELECT COUNT(*) AS c ...`. */
export function count(sql: string, ...params: unknown[]): number {
  return (db.prepare(sql).get(...params) as { c: number }).c;
}

/** Durées (ms) de `runs` exécutions successives ; renvoie médiane, min, max. */
export async function timeIt(fn: () => Promise<unknown> | unknown, runs = 5): Promise<{ medianMs: number; minMs: number; maxMs: number; runs: number }> {
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const t0 = performance.now();
    await fn();
    samples.push(performance.now() - t0);
  }
  samples.sort((a, b) => a - b);
  const r = (n: number) => Math.round(n * 100) / 100;
  return { medianMs: r(samples[Math.floor(samples.length / 2)]), minMs: r(samples[0]), maxMs: r(samples[samples.length - 1]), runs };
}

/** Facture de test insérée directement (données de contexte, pas un parcours audité). */
export function insertInvoiceFixture(opts: { id: string; clientId: string; clientName: string; tenantId: string; status: string; total: number; createdBy: string; serviceId?: string }): void {
  db.prepare(
    `INSERT INTO invoices (id, number, clientId, clientName, date, dueDate, subtotal, taxBase, total, status, tenant_id, created_by)
     VALUES (?, ?, ?, ?, '2026-11-01', '2026-12-01', ?, ?, ?, ?, ?, ?)`,
  ).run(opts.id, `FAC-${opts.id}`, opts.clientId, opts.clientName, opts.total, opts.total, opts.total, opts.status, opts.tenantId, opts.createdBy);
  db.prepare(
    `INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id, serviceId) VALUES (?, ?, 'Ligne de test', 1, ?, ?, ?, ?)`,
  ).run(`${opts.id}-l1`, opts.id, opts.total, opts.total, opts.tenantId, opts.serviceId ?? null);
}

/** Ajoute une preuve horodatée (JSON Lines) dans <AUDIT08_DIR>/evidence/<lot>.jsonl. */
export function recordEvidence(lot: string, id: string, payload: unknown): void {
  const dir = path.join(harness().auditDir, 'evidence');
  fs.mkdirSync(dir, { recursive: true });
  const line = JSON.stringify({ at: new Date().toISOString(), lot, id, dbPath: harness().dbPath, payload });
  fs.appendFileSync(path.join(dir, `${lot}.jsonl`), `${line}\n`);
}
