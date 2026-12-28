import db from '@/lib/db';
import { logAudit } from '@/lib/api/audit';
import crypto from 'crypto';
import { matchesSearch } from '@/lib/utils/text';
import { formatDate } from '@/lib/utils';

export type LedgerEntryType = 'IN' | 'OUT';

export interface LedgerEntry {
  id: string;
  tenant_id: string;
  date: string;
  type: LedgerEntryType;
  category: string;
  description: string;
  amount: number;
  paymentMethod: string;
  reference?: string | null;
  counterparty?: string | null;
  linkedInvoiceId?: string | null;
  linkedPaymentId?: string | null;
  proofImage?: string | null;
  hasProofImage?: number | boolean;
  created_by?: string | null;
  /** Nom de l'utilisateur qui a saisi l'écriture (traçabilité, lecture seule). */
  createdByName?: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt?: string | null;
}

export interface LedgerSummary {
  totalIn: number;
  totalOut: number;
  netBalance: number;
  countIn: number;
  countOut: number;
  byCategory: Record<string, number>;
  byPaymentMethod: Record<string, number>;
}

export interface LedgerFilters {
  tenantId: string;
  month?: string; // YYYY-MM
  startDate?: string; // YYYY-MM-DD
  endDate?: string; // YYYY-MM-DD
  type?: 'ALL' | 'IN' | 'OUT';
  category?: string;
  paymentMethod?: string;
  search?: string;
}

/** Ce qui permet de proposer des filtres qui correspondent aux écritures de l'entreprise (ADR-0106). */
export interface LedgerFacets {
  first: string | null;
  last: string | null;
  categories: string[];
}

/** Conditions communes à la liste et aux totaux : ils ne peuvent plus porter sur des écritures différentes. */
function buildWhere(filters: LedgerFilters): { sql: string; params: any[] } {
  let sql = 'WHERE tenant_id = ? AND deletedAt IS NULL';
  const params: any[] = [filters.tenantId];
  if (filters.month) {
    sql += ' AND substr(date, 1, 7) = ?';
    params.push(filters.month);
  }
  if (filters.startDate) {
    sql += ' AND substr(date, 1, 10) >= ?';
    params.push(filters.startDate);
  }
  if (filters.endDate) {
    sql += ' AND substr(date, 1, 10) <= ?';
    params.push(filters.endDate);
  }
  if (filters.type && filters.type !== 'ALL') {
    sql += ' AND type = ?';
    params.push(filters.type);
  }
  if (filters.category) {
    sql += ' AND category = ?';
    params.push(filters.category);
  }
  if (filters.paymentMethod) {
    sql += ' AND paymentMethod = ?';
    params.push(filters.paymentMethod);
  }
  return { sql, params };
}

/** Recherche sans tenir compte des accents ni de la casse (SQLite ne sait pas le faire pour « É »). */
function matchesLedgerSearch(entry: LedgerEntry, search: string): boolean {
  return matchesSearch(search, entry.description, entry.reference, entry.counterparty, entry.category, entry.paymentMethod, entry.date, formatDate(entry.date));
}

function summarize(entries: LedgerEntry[]): LedgerSummary {
  const summary: LedgerSummary = { totalIn: 0, totalOut: 0, netBalance: 0, countIn: 0, countOut: 0, byCategory: {}, byPaymentMethod: {} };
  for (const entry of entries) {
    const amount = Number(entry.amount) || 0;
    if (entry.type === 'IN') {
      summary.totalIn += amount;
      summary.countIn += 1;
    } else {
      summary.totalOut += amount;
      summary.countOut += 1;
    }
    summary.byCategory[entry.category] = (summary.byCategory[entry.category] || 0) + amount;
    summary.byPaymentMethod[entry.paymentMethod] = (summary.byPaymentMethod[entry.paymentMethod] || 0) + (entry.type === 'IN' ? amount : -amount);
  }
  summary.netBalance = summary.totalIn - summary.totalOut;
  return summary;
}

export const LedgerRepository = {
  findAll(filters: LedgerFilters): LedgerEntry[] {
    const where = buildWhere(filters);
    const rows = db.prepare(`
      SELECT
        id, tenant_id, date, type, category, description, amount,
        paymentMethod, reference, counterparty, linkedInvoiceId, linkedPaymentId,
        CASE WHEN proofImage IS NOT NULL AND length(proofImage) > 0 THEN 1 ELSE 0 END AS hasProofImage,
        created_by,
        (SELECT COALESCE(NULLIF(TRIM(u.name), ''), u.username) FROM users u WHERE u.id = ledger_entries.created_by) AS createdByName,
        createdAt, updatedAt, deletedAt
      FROM ledger_entries
      ${where.sql}
      ORDER BY date DESC, datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC
    `).all(...where.params) as LedgerEntry[];
    const search = filters.search?.trim();
    return search ? rows.filter((entry) => matchesLedgerSearch(entry, search)) : rows;
  },

  /** Dates extrêmes et catégories réellement utilisées. */
  getFacets(tenantId: string): LedgerFacets {
    const range = db.prepare(
      'SELECT MIN(date) AS first, MAX(date) AS last FROM ledger_entries WHERE tenant_id = ? AND deletedAt IS NULL'
    ).get(tenantId) as { first: string | null; last: string | null };
    const categories = db.prepare(
      "SELECT DISTINCT category FROM ledger_entries WHERE tenant_id = ? AND deletedAt IS NULL AND TRIM(COALESCE(category, '')) <> ''"
    ).all(tenantId) as { category: string }[];
    return { first: range?.first ?? null, last: range?.last ?? null, categories: categories.map((c) => c.category) };
  },

  getProofImage(id: string, tenantId?: string): string | null {
    const sql = tenantId
      ? 'SELECT proofImage FROM ledger_entries WHERE id = ? AND tenant_id = ? AND deletedAt IS NULL'
      : 'SELECT proofImage FROM ledger_entries WHERE id = ? AND deletedAt IS NULL';
    const row = (tenantId ? db.prepare(sql).get(id, tenantId) : db.prepare(sql).get(id)) as
      | { proofImage?: string | null }
      | undefined;
    return row?.proofImage ?? null;
  },

  getSummary(filters: LedgerFilters): LedgerSummary {
    if (filters.search?.trim()) return summarize(LedgerRepository.findAll(filters));
    const where = buildWhere(filters);
    const baseSql = `FROM ledger_entries ${where.sql}`;
    const params = where.params;

    // Totals and counts
    const summaryStmt = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as totalIn,
        COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as totalOut,
        COALESCE(SUM(CASE WHEN type = 'IN' THEN 1 ELSE 0 END), 0) as countIn,
        COALESCE(SUM(CASE WHEN type = 'OUT' THEN 1 ELSE 0 END), 0) as countOut
      ${baseSql}
    `);
    const summaryResult = summaryStmt.get(...params) as { totalIn: number; totalOut: number; countIn: number; countOut: number };

    // Group by category
    const catStmt = db.prepare(`SELECT category, COALESCE(SUM(amount), 0) as total ${baseSql} GROUP BY category`);
    const catResult = catStmt.all(...params) as { category: string; total: number }[];
    const byCategory: Record<string, number> = {};
    for (const row of catResult) {
      byCategory[row.category] = row.total;
    }

    // Group by payment method (solde net = Entrées - Sorties)
    const payStmt = db.prepare(`SELECT paymentMethod, COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE -amount END), 0) as total ${baseSql} GROUP BY paymentMethod`);
    const payResult = payStmt.all(...params) as { paymentMethod: string; total: number }[];
    const byPaymentMethod: Record<string, number> = {};
    for (const row of payResult) {
      byPaymentMethod[row.paymentMethod] = row.total;
    }

    return {
      totalIn: summaryResult.totalIn,
      totalOut: summaryResult.totalOut,
      netBalance: summaryResult.totalIn - summaryResult.totalOut,
      countIn: summaryResult.countIn,
      countOut: summaryResult.countOut,
      byCategory,
      byPaymentMethod,
    };
  },

  create(entry: Omit<LedgerEntry, 'id' | 'createdAt' | 'updatedAt' | 'deletedAt'>): LedgerEntry {
    const id = crypto.randomUUID();
    const createdAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO ledger_entries (
        id, tenant_id, date, type, category, description, amount, paymentMethod, reference, counterparty, linkedInvoiceId, linkedPaymentId, proofImage, created_by, createdAt, updatedAt
      ) VALUES (
        @id, @tenant_id, @date, @type, @category, @description, @amount, @paymentMethod, @reference, @counterparty, @linkedInvoiceId, @linkedPaymentId, @proofImage, @created_by, @createdAt, @updatedAt
      )
    `).run({
      ...entry,
      id,
      createdAt,
      updatedAt: createdAt,
      reference: entry.reference || null,
      counterparty: entry.counterparty || null,
      linkedInvoiceId: entry.linkedInvoiceId || null,
      linkedPaymentId: entry.linkedPaymentId || null,
      proofImage: entry.proofImage || null,
      created_by: entry.created_by || null,
    });

    return {
      ...entry,
      id,
      createdAt,
      updatedAt: createdAt,
      deletedAt: null,
    };
  },

  /** Écriture active d'une organisation (contrôles de droits avant suppression). */
  findById(id: string, tenantId: string): Pick<LedgerEntry, 'id' | 'type' | 'amount' | 'category' | 'description' | 'linkedInvoiceId' | 'linkedPaymentId' | 'created_by'> | undefined {
    return db.prepare(
      'SELECT id, type, amount, category, description, linkedInvoiceId, linkedPaymentId, created_by FROM ledger_entries WHERE id = ? AND tenant_id = ? AND deletedAt IS NULL'
    ).get(id, tenantId) as Pick<LedgerEntry, 'id' | 'type' | 'amount' | 'category' | 'description' | 'linkedInvoiceId' | 'linkedPaymentId' | 'created_by'> | undefined;
  },

  softDelete(id: string, tenantId: string, userId?: string, userName?: string): boolean {
    const entry = LedgerRepository.findById(id, tenantId);
    const info = db.prepare(`UPDATE ledger_entries SET deletedAt = datetime('now') WHERE id = ? AND tenant_id = ? AND deletedAt IS NULL`).run(id, tenantId);
    if (info.changes > 0) {
      const detail = entry
        ? `Suppression de l'écriture ${entry.type === 'OUT' ? 'de dépense' : 'de recette'} : ${Math.round(Number(entry.amount) || 0).toLocaleString('fr-FR').replace(/[  ]/g, ' ')} FCFA (${entry.category}${entry.description ? ` — ${entry.description}` : ''})`
        : `Suppression de l'écriture ${id}`;
      logAudit('DELETE', 'ledger_entry', id, detail, userId || 'system', userName || 'Système', tenantId);
      return true;
    }
    return false;
  }
};
