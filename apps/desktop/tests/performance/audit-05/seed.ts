/**
 * OUTIL D'AUDIT — Mission 05. Génération de données SYNTHÉTIQUES dans une base temporaire isolée.
 * Ne doit jamais être exécuté contre une base réelle : refuse tout chemin hors base de banc.
 *
 * Volumes (par niveau) — hypothèses explicites, pas des données réelles :
 *   S : petite structure (≈ 1 an d'activité légère)
 *   M : PME active (≈ 4 ans, ~100 factures/mois)
 *   L : stress (≈ 4 ans, ~500 factures/mois)
 */
import type Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import { computeTotals, DEFAULT_GABON_TAX_RATES } from '@workspace/database/fiscal';
import { prng } from './stats';

export type Tier = 'S' | 'M' | 'L';

export const VOLUMES: Record<Tier, {
  clients: number; services: number; trackedServices: number; quotes: number; invoices: number;
  itemsPerDoc: [number, number]; creditNotes: number; ledgerOut: number; stockMovements: number;
  auditLogs: number; users: number;
}> = {
  S: { clients: 50, services: 30, trackedServices: 10, quotes: 150, invoices: 300, itemsPerDoc: [2, 6], creditNotes: 15, ledgerOut: 300, stockMovements: 200, auditLogs: 1_000, users: 3 },
  M: { clients: 500, services: 200, trackedServices: 60, quotes: 2_500, invoices: 5_000, itemsPerDoc: [2, 8], creditNotes: 250, ledgerOut: 5_000, stockMovements: 3_000, auditLogs: 20_000, users: 8 },
  L: { clients: 3_000, services: 600, trackedServices: 150, quotes: 12_000, invoices: 25_000, itemsPerDoc: [2, 8], creditNotes: 1_200, ledgerOut: 25_000, stockMovements: 15_000, auditLogs: 100_000, users: 20 },
};

export const PERF_TENANT = 'aaaaaaaa-0000-4000-a000-0000000000a5';
/** UUIDv4 déterministe (format valide) : type de document + index. */
export function uid(kind: number, i: number): string {
  return kind.toString(16).padStart(8, '0') + '-0000-4000-8000-' + i.toString(16).padStart(12, '0');
}

export const PERF_ADMIN_ID = 'a0000000-0000-4000-8000-000000000001';
export const PERF_PASSWORD = 'Audit-05-Password!';

const TODAY = new Date('2026-11-17T12:00:00.000Z');
const PAY_METHODS = ['Virement Bancaire', 'Chèque', 'Airtel Money', 'Moov Money', 'Espèces'] as const;
const OUT_CATEGORIES = ['Carburant & Entretien Flotte', 'Achat de matériel & Équipements', 'Fournitures & Outillage', 'Loyer & Charges locatives', 'Télécommunications & Internet', 'Salaires & Charges sociales', 'Électricité & Eau (SEEG)'] as const;
// Répartition observée dans la base de dev (statuts hétérogènes conservés volontairement)
const INVOICE_STATUS = ['PAID', 'PAID', 'PAID', 'PAID', 'PAID', 'PAID', 'PARTIALLY_PAID', 'UNPAID', 'OVERDUE', 'CANCELLED'] as const;
const QUOTE_STATUS = ['CONVERTI', 'CONVERTI', 'CONVERTI', 'EN_ATTENTE', 'EXPIRED', 'REFUSE', 'draft'] as const;

function dayIso(daysAgo: number): string {
  const d = new Date(TODAY.getTime() - daysAgo * 86_400_000);
  return d.toISOString().slice(0, 10);
}
function tsIso(daysAgo: number, minutes = 0): string {
  return new Date(TODAY.getTime() - daysAgo * 86_400_000 + minutes * 60_000).toISOString();
}

export interface SeedResult {
  tier: Tier;
  durationMs: number;
  counts: Record<string, number>;
  clientIds: string[];
  serviceIds: string[];
  invoiceIds: string[];
  quoteIds: string[];
  dbFileBytes?: number;
}

export function seedSynthetic(db: Database.Database, tier: Tier, dbPath: string): SeedResult {
  if (!/facturier-perf-audit-[SML]\.sqlite$/.test(dbPath)) {
    throw new Error(`Refus : ${dbPath} n'est pas une base de banc d'essai.`);
  }
  const v = VOLUMES[tier];
  const rnd = prng(20261117 + tier.charCodeAt(0));
  const t0 = performance.now();
  const spanDays = tier === 'S' ? 365 : 4 * 365;
  const counts: Record<string, number> = {};
  const clientIds: string[] = [];
  const serviceIds: string[] = [];
  const invoiceIds: string[] = [];
  const quoteIds: string[] = [];
  const nowIso = TODAY.toISOString();

  db.transaction(() => {
    // Paramètres (taux fiscaux requis par plusieurs actions)
    db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, tenant_id, updated_at)
                VALUES (1, 'Entreprise Banc Audit', ?, ?, ?, 'FAC', 'DEV', 'PA', ?, ?)`)
      .run(DEFAULT_GABON_TAX_RATES.tvaRate, DEFAULT_GABON_TAX_RATES.tpsRate, DEFAULT_GABON_TAX_RATES.cssRate, PERF_TENANT, nowIso);

    // Utilisateurs
    const hash = bcrypt.hashSync(PERF_PASSWORD, 10);
    const insUser = db.prepare(`INSERT OR REPLACE INTO users (id, username, email, password, name, role, is_active, force_password_change, created_at, tenant_id)
                                VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)`);
    insUser.run(PERF_ADMIN_ID, 'perf-admin', 'perf-admin@audit.local', hash, 'Admin Banc', 'admin', tsIso(spanDays), PERF_TENANT);
    for (let i = 1; i < v.users; i++) {
      insUser.run(uid(0xa1, i), `perf-user-${i}`, `perf-user-${i}@audit.local`, hash, `Opérateur ${i}`, 'user', tsIso(spanDays - i), PERF_TENANT);
    }
    counts.users = v.users;

    // Clients
    const insClient = db.prepare(`INSERT INTO clients (id, name, email, phone, address, status, createdAt, created_by, tenant_id, updated_at)
                                  VALUES (?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)`);
    for (let i = 0; i < v.clients; i++) {
      const id = uid(0xc1, i);
      clientIds.push(id);
      insClient.run(id, `Client ${String(i).padStart(5, '0')} ${rnd.pick(['SARL', 'SA', 'ETS', 'GIE'])}`, `client${i}@exemple.ga`,
        `+241 0${rnd.int(1, 7)} ${rnd.int(10, 99)} ${rnd.int(10, 99)} ${rnd.int(10, 99)}`, `Quartier ${rnd.int(1, 40)}, Libreville`,
        tsIso(rnd.int(0, spanDays)), PERF_ADMIN_ID, PERF_TENANT, nowIso);
    }
    counts.clients = v.clients;

    // Services (dont une partie suivie en stock)
    const insService = db.prepare(`INSERT INTO services (id, name, description, category, unitPrice, createdAt, created_by, tenant_id, updated_at, trackStock, stockQuantity, minStockAlert, unit)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const prices: number[] = [];
    for (let i = 0; i < v.services; i++) {
      const id = uid(0x51, i);
      serviceIds.push(id);
      const price = rnd.int(5, 500) * 1000;
      prices.push(price);
      const tracked = i < v.trackedServices ? 1 : 0;
      insService.run(id, `Prestation ${String(i).padStart(4, '0')}`, 'Description synthétique', rnd.pick(['Maintenance', 'Fourniture', 'Conseil']),
        price, tsIso(spanDays), PERF_ADMIN_ID, PERF_TENANT, nowIso, tracked, tracked ? rnd.int(0, 500) : 0, tracked ? 5 : 0, 'u');
    }
    counts.services = v.services;

    const makeItems = () => {
      const n = rnd.int(v.itemsPerDoc[0], v.itemsPerDoc[1]);
      const items: Array<{ serviceIdx: number; quantity: number; unitPrice: number; total: number }> = [];
      for (let k = 0; k < n; k++) {
        const serviceIdx = rnd.int(0, v.services - 1);
        const quantity = rnd.chance(0.2) ? rnd.int(1, 40) / 4 : rnd.int(1, 20);
        const unitPrice = prices[serviceIdx];
        items.push({ serviceIdx, quantity, unitPrice, total: Math.round(quantity * unitPrice) });
      }
      return items;
    };

    // Devis + lignes
    const insQuote = db.prepare(`INSERT INTO quotes (id, number, clientId, clientName, date, dueDate, subtotal, discount, taxBase, tpsAmount, tvaAmount, cssAmount, total, status, subject, createdAt, created_by, tenant_id, updated_at)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insQuoteItem = db.prepare(`INSERT INTO quote_items (id, quoteId, description, quantity, unitPrice, total, tenant_id, updated_at, serviceId)
                                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    let quoteItems = 0;
    for (let i = 0; i < v.quotes; i++) {
      const id = uid(0xd1, i);
      quoteIds.push(id);
      const daysAgo = Math.floor(((v.quotes - i) / v.quotes) * spanDays);
      const ci = rnd.int(0, v.clients - 1);
      const items = makeItems();
      const t = computeTotals(items.map((it) => ({ quantity: it.quantity, unitPrice: it.unitPrice })), 0, DEFAULT_GABON_TAX_RATES);
      insQuote.run(id, `DEV-${String(i + 1).padStart(5, '0')}/PA/${dayIso(daysAgo).slice(0, 4)}`, clientIds[ci], `Client ${String(ci).padStart(5, '0')}`,
        dayIso(daysAgo), dayIso(daysAgo - 30), t.subtotal, t.discount, t.taxBase, t.tpsAmount, t.tvaAmount, t.cssAmount, t.total,
        rnd.pick(QUOTE_STATUS), 'Devis synthétique', tsIso(daysAgo), PERF_ADMIN_ID, PERF_TENANT, nowIso);
      items.forEach((it, k) => {
        insQuoteItem.run(uid(0xd2, i * 16 + k), id, `Ligne ${k + 1}`, it.quantity, it.unitPrice, it.total, PERF_TENANT, nowIso, serviceIds[it.serviceIdx]);
        quoteItems++;
      });
    }
    counts.quotes = v.quotes;
    counts.quote_items = quoteItems;

    // Factures + lignes + paiements + écritures IN liées
    const insInvoice = db.prepare(`INSERT INTO invoices (id, number, quoteId, clientId, clientName, date, dueDate, subtotal, discount, taxBase, tpsAmount, tvaAmount, cssAmount, total, status, subject, createdAt, created_by, tenant_id, updated_at)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insInvoiceItem = db.prepare(`INSERT INTO invoice_items (id, invoiceId, description, quantity, unitPrice, total, tenant_id, updated_at, serviceId)
                                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insPayment = db.prepare(`INSERT INTO payments (id, invoiceId, amount, paymentMethod, date, reference, createdAt, created_by, tenant_id, updated_at)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insLedger = db.prepare(`INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, reference, counterparty, linkedInvoiceId, linkedPaymentId, created_by, createdAt, updatedAt)
                                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    let invoiceItems = 0;
    let payments = 0;
    let ledgerIn = 0;
    const paidInvoices: Array<{ id: string; total: number; clientId: string; daysAgo: number }> = [];
    for (let i = 0; i < v.invoices; i++) {
      const id = uid(0xf1, i);
      invoiceIds.push(id);
      const daysAgo = Math.floor(((v.invoices - i) / v.invoices) * spanDays);
      const ci = rnd.int(0, v.clients - 1);
      const items = makeItems();
      const discount = rnd.chance(0.15) ? rnd.int(1, 20) * 1000 : 0;
      const t = computeTotals(items.map((it) => ({ quantity: it.quantity, unitPrice: it.unitPrice })), discount, DEFAULT_GABON_TAX_RATES);
      const status = rnd.pick(INVOICE_STATUS);
      const quoteId = rnd.chance(0.5) ? quoteIds[rnd.int(0, quoteIds.length - 1)] : null;
      insInvoice.run(id, `FAC-${String(i + 1).padStart(5, '0')}/PA/${dayIso(daysAgo).slice(0, 4)}`, quoteId, clientIds[ci], `Client ${String(ci).padStart(5, '0')}`,
        dayIso(daysAgo), dayIso(daysAgo - 30), t.subtotal, t.discount, t.taxBase, t.tpsAmount, t.tvaAmount, t.cssAmount, t.total,
        status, 'Facture synthétique', tsIso(daysAgo), rnd.chance(0.8) ? PERF_ADMIN_ID : uid(0xa1, rnd.int(1, Math.max(1, v.users - 1))), PERF_TENANT, nowIso);
      items.forEach((it, k) => {
        insInvoiceItem.run(uid(0xf2, i * 16 + k), id, `Ligne ${k + 1}`, it.quantity, it.unitPrice, it.total, PERF_TENANT, nowIso, serviceIds[it.serviceIdx]);
        invoiceItems++;
      });
      if (status === 'PAID' || status === 'PARTIALLY_PAID') {
        const amount = status === 'PAID' ? t.total : Math.round(t.total / 2);
        const payId = uid(0xe1, i);
        const payDays = Math.max(0, daysAgo - rnd.int(0, 30));
        const method = rnd.pick(PAY_METHODS);
        insPayment.run(payId, id, amount, method, dayIso(payDays), `REF-${i}`, tsIso(payDays), PERF_ADMIN_ID, PERF_TENANT, nowIso);
        insLedger.run(uid(0x11, i), PERF_TENANT, dayIso(payDays), 'IN', 'Règlement Facture Client', `Règlement facture ${i + 1}`, amount, method, `REF-${i}`,
          `Client ${String(ci).padStart(5, '0')}`, id, payId, PERF_ADMIN_ID, tsIso(payDays), tsIso(payDays));
        payments++;
        ledgerIn++;
        if (status === 'PAID') paidInvoices.push({ id, total: t.total, clientId: clientIds[ci], daysAgo });
      }
    }
    counts.invoices = v.invoices;
    counts.invoice_items = invoiceItems;
    counts.payments = payments;

    // Écritures OUT (charges) + garantie d'au moins une entrée IN du mois courant
    for (let i = 0; i < v.ledgerOut; i++) {
      const daysAgo = rnd.int(0, spanDays);
      insLedger.run(uid(0x12, i), PERF_TENANT, dayIso(daysAgo), 'OUT', rnd.pick(OUT_CATEGORIES), `Charge ${i}`, rnd.int(5, 900) * 1000,
        rnd.pick(PAY_METHODS), null, 'Fournisseur', null, null, PERF_ADMIN_ID, tsIso(daysAgo), tsIso(daysAgo));
    }
    insLedger.run(uid(0x13, 0), PERF_TENANT, dayIso(1), 'IN', 'Règlement Facture Client', 'Encaissement du mois', 150_000, 'Espèces', null, 'Client', null, null, PERF_ADMIN_ID, tsIso(1), tsIso(1));
    counts.ledger_entries = ledgerIn + v.ledgerOut + 1;

    // Avoirs
    const insCn = db.prepare(`INSERT INTO credit_notes (id, number, invoiceId, clientId, clientName, date, reason, subtotal, taxBase, tpsAmount, tvaAmount, cssAmount, total, status, createdAt, created_by, tenant_id, updated_at)
                              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insCnItem = db.prepare(`INSERT INTO credit_note_items (id, creditNoteId, description, quantity, unitPrice, total, tenant_id, updated_at)
                                  VALUES (?, ?, ?, 1, ?, ?, ?, ?)`);
    const cnCount = Math.min(v.creditNotes, paidInvoices.length);
    for (let i = 0; i < cnCount; i++) {
      const inv = paidInvoices[rnd.int(0, paidInvoices.length - 1)];
      const amount = Math.round(inv.total * 0.1);
      const id = uid(0xc5, i);
      insCn.run(id, `AV-${String(i + 1).padStart(5, '0')}/PA/2026`, inv.id, inv.clientId, 'Client', dayIso(Math.max(0, inv.daysAgo - 5)), 'Geste commercial',
        amount, amount, 0, 0, 0, amount, rnd.chance(0.8) ? 'applied' : 'open', tsIso(inv.daysAgo), PERF_ADMIN_ID, PERF_TENANT, nowIso);
      insCnItem.run(uid(0xc6, i), id, 'Remise sur facture', amount, amount, PERF_TENANT, nowIso);
    }
    counts.credit_notes = cnCount;

    // Mouvements de stock
    const insMove = db.prepare(`INSERT INTO stock_movements (id, tenant_id, serviceId, type, quantity, previousStock, newStock, referenceDoc, notes, created_by, createdAt, updatedAt)
                                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (let i = 0; i < v.stockMovements; i++) {
      const daysAgo = rnd.int(0, spanDays);
      const q = rnd.int(1, 20);
      insMove.run(uid(0x5e, i), PERF_TENANT, serviceIds[rnd.int(0, v.trackedServices - 1)], rnd.pick(['INVENTORY_IN', 'INVOICE_DEDUCTION', 'INVOICE_DEDUCTION', 'INVENTORY_OUT']),
        q, 100, 100 - q, `FAC-${i}`, null, PERF_ADMIN_ID, tsIso(daysAgo), tsIso(daysAgo));
    }
    counts.stock_movements = v.stockMovements;

    // Journal d'audit
    const insAudit = db.prepare(`INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id, updated_at)
                                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (let i = 0; i < v.auditLogs; i++) {
      const daysAgo = Math.floor(((v.auditLogs - i) / v.auditLogs) * spanDays);
      insAudit.run(uid(0xa7, i), PERF_ADMIN_ID, 'Admin Banc', rnd.pick(['LOGIN', 'CREATE_INVOICE', 'UPDATE_QUOTE', 'CREATE_PAYMENT', 'DELETE_CLIENT']),
        rnd.pick(['auth', 'invoice', 'quote', 'payment', 'client']), `entity-${i}`, `Action synthétique numéro ${i} effectuée par le banc`, tsIso(daysAgo), PERF_TENANT, nowIso);
    }
    counts.audit_logs = v.auditLogs;

    // Séquences cohérentes avec les numéros générés
    const insSeq = db.prepare('INSERT OR REPLACE INTO sequences (name, current_value, last_year) VALUES (?, ?, 2026)');
    insSeq.run('invoice', v.invoices);
    insSeq.run('quote', v.quotes);
    insSeq.run('credit_note', cnCount);
  })();

  return { tier, durationMs: performance.now() - t0, counts, clientIds, serviceIds, invoiceIds, quoteIds };
}
