import db from '@/lib/db';
import { ROLES, INVOICE_STATUS } from '@/lib/constants';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { buildOwnershipFilter } from '@/lib/api/ownership';
import { ownershipScope } from '@/lib/permissions';
import type {
  LedgerSummaryMetrics,
  ForecastMetrics,
  StockDashboardMetrics,
  QuotesPipelineMetrics,
} from '@/lib/types/api';

type DbTotal = { total: number | null };
type DbCount = { count: number };

/**
 * Nombre de mois calendaires couverts entre deux dates AAAA-MM-JJ, bornes comprises (au moins 1).
 * Exporté pour les tests (ADR-0102).
 */
export function monthsSpanned(firstDate: string | null | undefined, lastDate: string | null | undefined): number {
  const parse = (d: string | null | undefined) => (d && /^\d{4}-\d{2}/.test(d) ? [Number(d.slice(0, 4)), Number(d.slice(5, 7))] : null);
  const a = parse(firstDate);
  const b = parse(lastDate);
  if (!a || !b) return 1;
  return Math.max(1, (b[0] - a[0]) * 12 + (b[1] - a[1]) + 1);
}

export const MetricsRepository = {
  getTotalRevenue(userId: string, role: string, dateFilter: string, tenantId?: string | null): number {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT COALESCE(ROUND(COALESCE(SUM(p.amount), 0), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE ${dateFilter} AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND i.status IN ('${INVOICE_STATUS.PAID}', '${INVOICE_STATUS.PARTIALLY_PAID}')${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    const row = db.prepare(query).get(...params) as DbTotal | undefined;
    return row?.total ?? 0;
  },

  getPendingRevenue(
    userId: string,
    role: string,
    dateFilter: string,
    tenantId?: string | null,
    netOfCreditNotes: boolean = false
  ): number {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    const creditNotesSubquery = netOfCreditNotes
      ? " - COALESCE((SELECT SUM(total) FROM credit_notes WHERE invoiceId = i.id AND COALESCE(deletedAt, '') = ''), 0)"
      : "";

    let query = `
      SELECT COALESCE(ROUND(SUM(
        MAX(0, i.total - COALESCE((SELECT SUM(amount) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL), 0)${creditNotesSubquery})
      ), 0), 0) as total
      FROM invoices i
      WHERE ${dateFilter} AND i.deletedAt IS NULL AND UPPER(i.status) IN ('UNPAID', 'PARTIALLY_PAID', 'PARTIAL', 'OVERDUE', 'PENDING', 'SENT', 'OPEN')${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    const row = db.prepare(query).get(...params) as DbTotal | undefined;
    return row?.total ?? 0;
  },

  getOverdueRevenue(userId: string, role: string, tenantId?: string | null): number {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT COALESCE(ROUND(SUM(MAX(0, i.total - COALESCE((SELECT SUM(amount) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL), 0) - COALESCE((SELECT SUM(total) FROM credit_notes WHERE invoiceId = i.id AND COALESCE(deletedAt, '') = ''), 0))), 0), 0) as total FROM invoices i
      WHERE dueDate < date('now', 'localtime') AND UPPER(status) IN ('UNPAID', 'PARTIALLY_PAID', 'PARTIAL', 'OVERDUE', 'PENDING', 'SENT', 'OPEN') AND deletedAt IS NULL${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    const row = db.prepare(query).get(...params) as DbTotal | undefined;
    return row?.total ?? 0;
  },

  getInvoiceCounts(
    userId: string,
    role: string,
    dateFilter: 'month' | 'quarter' | 'year' | 'all' | 'custom' = 'month',
    tenantId?: string | null,
    customBounds?: { start: string; end: string }
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let dateSql = "1=1";
    if (dateFilter === 'month') {
      dateSql = "date >= date('now', '-30 days')";
    } else if (dateFilter === 'quarter') {
      dateSql = "date >= date('now', '-3 months')";
    } else if (dateFilter === 'year') {
      dateSql = "strftime('%Y', date) = strftime('%Y', 'now')";
    } else if (dateFilter === 'custom' && customBounds?.start && customBounds?.end) {
      const safeStart = customBounds.start.replace(/[^0-9-]/g, '');
      const safeEnd = customBounds.end.replace(/[^0-9-]/g, '');
      dateSql = `date >= '${safeStart}' AND date <= '${safeEnd}'`;
    } else if (dateFilter === 'all') {
      dateSql = "1=1";
    }

    const getCount = (statusWhere: string, ignoreDate: boolean = false) => {
      const whereClause = ignoreDate ? `(${statusWhere})` : `(${statusWhere}) AND (${dateSql})`;
      let query = `SELECT COUNT(*) as count FROM invoices WHERE ${whereClause} AND deletedAt IS NULL${tf.sql}`;
      const params: unknown[] = [...tf.params];
      {
        const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
        query += own.sql;
        params.push(...own.params);
      }
      return (db.prepare(query).get(...params) as DbCount | undefined)?.count ?? 0;
    };

    const getNetUnpaidCount = () => {
      const tfI = buildTenantFilter(activeTenantId, 'i');
      let query = `
        SELECT COUNT(*) as count FROM invoices i
        WHERE i.deletedAt IS NULL
          AND UPPER(i.status) NOT IN ('DRAFT', 'BROUILLON', 'CANCELLED', 'ANNULEE', 'PAID', 'PAYEE')
          AND (i.total - COALESCE((SELECT SUM(amount) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL), 0) - COALESCE((SELECT SUM(total) FROM credit_notes WHERE invoiceId = i.id AND (deletedAt IS NULL OR deletedAt = '')), 0)) > 0
          ${tfI.sql}
      `;
      const params: unknown[] = [...tfI.params];
      {
        const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
        query += own.sql;
        params.push(...own.params);
      }
      return (db.prepare(query).get(...params) as DbCount | undefined)?.count ?? 0;
    };

    const netUnpaid = getNetUnpaidCount();
    return {
      paidCount: getCount(`UPPER(status) = 'PAID'`),
      unpaidCount: netUnpaid,
      partiallyPaidCount: 0,
      totalInvoicesCount: getCount(`UPPER(status) != 'CANCELLED'`)
    };
  },

  getPendingQuotesCount(userId: string, role: string, tenantId?: string | null): number {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `SELECT COUNT(*) as count FROM quotes WHERE UPPER(status) NOT IN ('CONVERTI', 'REFUSE', 'EXPIRE', 'EXPIRED', 'REJECTED', 'DRAFT', 'BROUILLON', 'INVOICED', 'ARCHIVED', 'CANCELLED') AND deletedAt IS NULL AND (validUntil IS NULL OR date(validUntil) >= date('now', 'localtime'))${tf.sql}`;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    const row = db.prepare(query).get(...params) as DbCount | undefined;
    return row?.count ?? 0;
  },

  getTopClients(
    userId: string,
    role: string,
    tenantId?: string | null,
    customBounds?: { start: string; end: string }
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `
      SELECT clientName, COALESCE(ROUND(SUM(total), 0), 0) as totalRevenue
      FROM invoices
      WHERE deletedAt IS NULL AND status != '${INVOICE_STATUS.CANCELLED}'${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    if (customBounds?.start && customBounds?.end) {
      query += ' AND date >= ? AND date <= ?';
      params.push(customBounds.start, customBounds.end);
    }
    {
      const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    query += ' GROUP BY clientName ORDER BY totalRevenue DESC LIMIT 5';
    return db.prepare(query).all(...params) as Array<{ clientName: string; totalRevenue: number }>;
  },

  getUserPerformance(
    role: string,
    tenantId?: string | null,
    customBounds?: { start: string; end: string }
  ) {
    if (ownershipScope(role, null).kind !== 'all') return []; // E2 : performance par utilisateur, administrateur seulement
    // M5 : une facture n'est rattachée à un compte que par son identifiant stable (`created_by = users.id`). Plus aucun
    // rattachement par nom de connexion, nom affiché ou motif `usr-<nom>` : un auteur absent de `users` reste inconnu
    // et n'est jamais compté au profit d'un autre compte (données historiques préservées, BD-10).
    const tf = buildTenantFilter(tenantId, 'u');
    const dateJoinClause = customBounds?.start && customBounds?.end
      ? ' AND i.date >= ? AND i.date <= ?'
      : '';
    const params: unknown[] = customBounds?.start && customBounds?.end
      ? [customBounds.start, customBounds.end, ...tf.params]
      : [...tf.params];

    return db.prepare(`
      SELECT u.name,
             COUNT(i.id) as docsCount,
             COALESCE(ROUND(COALESCE(SUM(i.total), 0), 0), 0) as totalRevenue
      FROM users u
      LEFT JOIN invoices i ON i.created_by = u.id AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE')${dateJoinClause}
      WHERE u.deletedAt IS NULL AND u.role IN ('${ROLES.USER}', '${ROLES.OPERATOR}')${tf.sql}
      GROUP BY u.id, u.name
      ORDER BY totalRevenue DESC, docsCount DESC, u.name ASC
    `).all(...params) as Array<{ name: string; docsCount: number; totalRevenue: number }>;
  },

  getDailyRevenueGrouped(userId: string, role: string, startDateStr: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT p.date, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE p.date >= ? AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
    `;
    const params: unknown[] = [startDateStr, ...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    query += ' GROUP BY p.date';
    return db.prepare(query).all(...params) as Array<{ date: string; total: number }>;
  },

  getMonthlyRevenueGrouped(userId: string, role: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT strftime('%m', p.date) as monthStr, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE strftime('%Y', p.date) = strftime('%Y', 'now') AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    query += ' GROUP BY monthStr';
    return db.prepare(query).all(...params) as Array<{ monthStr: string; total: number }>;
  },

  getPaymentMethodDistribution(
    userId: string,
    role: string,
    tenantId?: string | null,
    dateFilterOrBounds?: string | { start: string; end: string },
    customBounds?: { start: string; end: string }
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tfI = buildTenantFilter(activeTenantId, 'i');
    const tf = buildTenantFilter(activeTenantId);

    let effectiveDateFilter = "1=1";
    let bounds: { start: string; end: string } | undefined;

    if (typeof dateFilterOrBounds === 'string') {
      effectiveDateFilter = dateFilterOrBounds;
      bounds = customBounds;
    } else if (typeof dateFilterOrBounds === 'object' && dateFilterOrBounds !== null) {
      bounds = dateFilterOrBounds;
      effectiveDateFilter = "1=1";
    }

    let pDateClause = effectiveDateFilter;
    let lDateClause = effectiveDateFilter.replace(/\bp\./g, '').replace(/\bi\./g, '');
    const pDateParams: unknown[] = [];
    const lDateParams: unknown[] = [];

    if (bounds?.start && bounds?.end) {
      pDateClause = '(p.date >= ? AND p.date <= ?)';
      lDateClause = '(date >= ? AND date <= ?)';
      pDateParams.push(bounds.start, bounds.end);
      lDateParams.push(bounds.start, bounds.end);
    }

    // 1. Query payments table (joined to invoices for tenant/status filtering)
    let payQuery = `
      SELECT 
        p.paymentMethod, 
        COALESCE(ROUND(SUM(p.amount), 0), 0) as totalAmount,
        COUNT(*) as count
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE ${pDateClause}
        AND p.deletedAt IS NULL 
        AND i.deletedAt IS NULL 
        AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
    `;
    const payParams: unknown[] = [...pDateParams, ...tfI.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      payQuery += own.sql;
      payParams.push(...own.params);
    }
    payQuery += ' GROUP BY p.paymentMethod';

    let rows = db.prepare(payQuery).all(...payParams) as Array<{ paymentMethod: string; totalAmount: number; count: number }>;

    // 2. Fallback to ledger_entries (type = 'IN') if payments returned no data
    const payTotal = rows.reduce((acc, r) => acc + Number(r.totalAmount || 0), 0);
    if (payTotal === 0) {
      let ledgerQuery = `
        SELECT
          paymentMethod,
          COALESCE(ROUND(SUM(amount), 0), 0) as totalAmount,
          COUNT(*) as count
        FROM ledger_entries
        WHERE ${lDateClause}
          AND type = 'IN'
          AND deletedAt IS NULL${tf.sql}
      `;
      const ledgerParams: unknown[] = [...lDateParams, ...tf.params];
      {
        const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
        ledgerQuery += own.sql;
        ledgerParams.push(...own.params);
      }
      ledgerQuery += ' GROUP BY paymentMethod';
      const ledgerRows = db.prepare(ledgerQuery).all(...ledgerParams) as Array<{ paymentMethod: string; totalAmount: number; count: number }>;
      if (ledgerRows.length > 0 && ledgerRows.some((r) => Number(r.totalAmount || 0) > 0)) {
        rows = ledgerRows;
      }
    }

    // 3. Normalize into canonical payment method names
    const canonicalMap = new Map<string, { amount: number; count: number }>();
    function normalize(name: string): string {
      const s = (name || '').toLowerCase();
      if (s.includes('virement')) return 'Virement';
      if (s.includes('chèque') || s.includes('cheque')) return 'Chèque';
      if (s.includes('airtel')) return 'Airtel Money';
      if (s.includes('moov')) return 'Moov Money';
      if (s.includes('espèce') || s.includes('espece') || s.includes('cash')) return 'Espèces';
      return name?.trim() || 'Autre';
    }

    for (const r of rows) {
      const m = normalize(r.paymentMethod);
      const ex = canonicalMap.get(m) || { amount: 0, count: 0 };
      canonicalMap.set(m, {
        amount: ex.amount + Math.round(Number(r.totalAmount || 0)),
        count: ex.count + Number(r.count || 0),
      });
    }

    const grandTotal = Array.from(canonicalMap.values()).reduce((sum, item) => sum + item.amount, 0);
    const totalCount = Array.from(canonicalMap.values()).reduce((sum, item) => sum + item.count, 0);

    const order = ['Virement', 'Chèque', 'Airtel Money', 'Moov Money', 'Espèces'];
    const activeItems: Array<{ method: string; amount: number; count: number }> = [];
    for (const name of order) {
      const data = canonicalMap.get(name);
      if (data && data.amount > 0) {
        activeItems.push({ method: name, amount: data.amount, count: data.count });
      }
    }
    for (const [key, data] of canonicalMap.entries()) {
      if (!order.includes(key) && data.amount > 0) {
        activeItems.push({ method: key, amount: data.amount, count: data.count });
      }
    }

    if (grandTotal === 0 || activeItems.length === 0) {
      return { totalAmount: 0, totalCount: 0, methods: [] };
    }

    // 4. Exact percentage distribution using Hamilton (Largest Remainder) method: sum is strictly 100%
    let sumFloor = 0;
    const withPercentages = activeItems.map((item) => {
      const rawPct = (item.amount / grandTotal) * 100;
      const floorPct = Math.floor(rawPct);
      const rem = rawPct - floorPct;
      sumFloor += floorPct;
      return { ...item, floorPct, rem, percentage: floorPct };
    });

    const diff = 100 - sumFloor;
    withPercentages.sort((a, b) => b.rem - a.rem);
    for (let i = 0; i < withPercentages.length; i++) {
      if (i < diff) {
        withPercentages[i].percentage = withPercentages[i].floorPct + 1;
      }
    }

    // Sort according to canonical business order
    withPercentages.sort((a, b) => {
      const idxA = order.indexOf(a.method);
      const idxB = order.indexOf(b.method);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return b.amount - a.amount;
    });

    const methods = withPercentages.map(({ method, amount, percentage, count }) => ({
      method,
      paymentMethod: method,
      amount,
      percentage,
      count,
    }));

    return { totalAmount: grandTotal, totalCount, methods };
  },

  getRangeDailySeries(
    userId: string,
    role: string,
    startDateStr: string,
    endDateStr: string,
    tenantId?: string | null
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tfI = buildTenantFilter(activeTenantId, 'i');
    const tf = buildTenantFilter(activeTenantId);

    let payQuery = `
      SELECT p.date as keyStr, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE p.date >= ? AND p.date <= ? AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
    `;
    const payParams: unknown[] = [startDateStr, endDateStr, ...tfI.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      payQuery += own.sql;
      payParams.push(...own.params);
    }
    payQuery += ' GROUP BY keyStr';
    const payments = db.prepare(payQuery).all(...payParams) as Array<{ keyStr: string; total: number }>;

    const ledger = db.prepare(`
      SELECT date as keyStr,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; income: number; expense: number }>;

    const invoiced = db.prepare(`
      SELECT date as keyStr, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; total: number }>;

    return { payments, ledger, invoiced };
  },

  getRangeMonthlySeries(
    userId: string,
    role: string,
    startDateStr: string,
    endDateStr: string,
    tenantId?: string | null
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tfI = buildTenantFilter(activeTenantId, 'i');
    const tf = buildTenantFilter(activeTenantId);

    let payQuery = `
      SELECT strftime('%Y-%m', p.date) as keyStr, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE p.date >= ? AND p.date <= ? AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
    `;
    const payParams: unknown[] = [startDateStr, endDateStr, ...tfI.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      payQuery += own.sql;
      payParams.push(...own.params);
    }
    payQuery += ' GROUP BY keyStr';
    const payments = db.prepare(payQuery).all(...payParams) as Array<{ keyStr: string; total: number }>;

    const ledger = db.prepare(`
      SELECT strftime('%Y-%m', date) as keyStr,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; income: number; expense: number }>;

    const invoiced = db.prepare(`
      SELECT strftime('%Y-%m', date) as keyStr, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; total: number }>;

    return { payments, ledger, invoiced };
  },

  getRangeYearlySeries(
    userId: string,
    role: string,
    startDateStr: string,
    endDateStr: string,
    tenantId?: string | null
  ) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tfI = buildTenantFilter(activeTenantId, 'i');
    const tf = buildTenantFilter(activeTenantId);

    let payQuery = `
      SELECT strftime('%Y', p.date) as keyStr, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE p.date >= ? AND p.date <= ? AND p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
    `;
    const payParams: unknown[] = [startDateStr, endDateStr, ...tfI.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      payQuery += own.sql;
      payParams.push(...own.params);
    }
    payQuery += ' GROUP BY keyStr';
    const payments = db.prepare(payQuery).all(...payParams) as Array<{ keyStr: string; total: number }>;

    const ledger = db.prepare(`
      SELECT strftime('%Y', date) as keyStr,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; income: number; expense: number }>;

    const invoiced = db.prepare(`
      SELECT strftime('%Y', date) as keyStr, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE date >= ? AND date <= ? AND deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY keyStr
    `).all(startDateStr, endDateStr, ...tf.params) as Array<{ keyStr: string; total: number }>;

    return { payments, ledger, invoiced };
  },

  getRecentActivity(userId: string, role: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `SELECT id, action, details, createdAt, userName FROM audit_logs WHERE 1=1${tf.sql}`;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'userId'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    query += " ORDER BY datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC LIMIT 5";
    return db.prepare(query).all(...params) as Array<{ id: string; action: string; details: string; createdAt: string; userName: string | null }>;
  },

  getLedgerSummary(userId: string, role: string, dateFilter: string, tenantId?: string | null): LedgerSummaryMetrics {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    // Filter date on ledger_entries: clean any alias prefixes from dateFilter (e.g. p.date -> date)
    const lDateFilter = dateFilter.replace(/\bp\./g, '').replace(/\bi\./g, '');

    const query = `
      SELECT
        COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as totalIn,
        COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as totalOut
      FROM ledger_entries
      WHERE ${lDateFilter} AND deletedAt IS NULL${tf.sql}
    `;
    const row = db.prepare(query).get(...tf.params) as { totalIn: number; totalOut: number } | undefined;
    let totalIn = Math.round(row?.totalIn ?? 0);
    const totalOut = Math.round(row?.totalOut ?? 0);

    // Fallback: if ledger has no IN entries but payments exist, use total revenue for totalIn
    if (totalIn === 0) {
      const revenue = this.getTotalRevenue(userId, role, dateFilter, activeTenantId);
      if (revenue > 0) {
        totalIn = revenue;
      }
    }
    const netTreasury = totalIn - totalOut;

    // Average monthly expenses over the last 90 days (or all-time)
    const avgExpenseRow = db.prepare(`
      SELECT COALESCE(SUM(amount), 0) as totalExpenses
      FROM ledger_entries
      WHERE type = 'OUT' AND date >= date('now', '-90 days') AND deletedAt IS NULL${tf.sql}
    `).get(...tf.params) as { totalExpenses: number } | undefined;

    let averageMonthlyExpenses = Math.round((avgExpenseRow?.totalExpenses ?? 0) / 3);
    if (averageMonthlyExpenses === 0) {
      // ADR-0102 : moyenne MENSUELLE sur toute l'historique (total ÷ nombre de mois couverts), et non le total
      // de toutes les dépenses compté comme une seule mensualité.
      const allExpenseRow = db.prepare(`
        SELECT COALESCE(SUM(amount), 0) as totalExpenses,
               MIN(date) as firstDate,
               MAX(date) as lastDate
        FROM ledger_entries
        WHERE type = 'OUT' AND deletedAt IS NULL${tf.sql}
      `).get(...tf.params) as { totalExpenses: number; firstDate: string | null; lastDate: string | null } | undefined;
      const total = allExpenseRow?.totalExpenses ?? 0;
      averageMonthlyExpenses = Math.round(total / monthsSpanned(allExpenseRow?.firstDate, allExpenseRow?.lastDate));
    }

    return {
      totalIn,
      totalOut,
      netTreasury,
      averageMonthlyExpenses,
    };
  },

  getDailyLedgerGrouped(startDateStr: string, activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT date,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE date >= ? AND deletedAt IS NULL${tf.sql}
      GROUP BY date
    `;
    return db.prepare(query).all(startDateStr, ...tf.params) as Array<{ date: string; income: number; expense: number }>;
  },

  getMonthlyLedgerGrouped(activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT strftime('%m', date) as monthStr,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE strftime('%Y', date) = strftime('%Y', 'now') AND deletedAt IS NULL${tf.sql}
      GROUP BY monthStr
    `;
    return db.prepare(query).all(...tf.params) as Array<{ monthStr: string; income: number; expense: number }>;
  },

  getDailyInvoicedGrouped(startDateStr: string, activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT date, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE date >= ? AND deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY date
    `;
    return db.prepare(query).all(startDateStr, ...tf.params) as Array<{ date: string; total: number }>;
  },

  getMonthlyInvoicedGrouped(activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT strftime('%m', date) as monthStr, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE strftime('%Y', date) = strftime('%Y', 'now') AND deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY monthStr
    `;
    return db.prepare(query).all(...tf.params) as Array<{ monthStr: string; total: number }>;
  },

  getYearlyRevenueGrouped(userId: string, role: string, tenantId?: string | null) {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');

    let query = `
      SELECT strftime('%Y', p.date) as yearStr, COALESCE(ROUND(SUM(p.amount), 0), 0) as total
      FROM payments p
      JOIN invoices i ON p.invoiceId = i.id
      WHERE p.deletedAt IS NULL AND i.deletedAt IS NULL AND UPPER(i.status) IN ('PAID', 'PARTIALLY_PAID', 'PARTIAL', 'PAYEE')${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    query += ' GROUP BY yearStr ORDER BY yearStr ASC';
    return db.prepare(query).all(...params) as Array<{ yearStr: string; total: number }>;
  },

  getYearlyLedgerGrouped(activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT strftime('%Y', date) as yearStr,
             COALESCE(SUM(CASE WHEN type = 'IN' THEN amount ELSE 0 END), 0) as income,
             COALESCE(SUM(CASE WHEN type = 'OUT' THEN amount ELSE 0 END), 0) as expense
      FROM ledger_entries
      WHERE deletedAt IS NULL${tf.sql}
      GROUP BY yearStr
      ORDER BY yearStr ASC
    `;
    return db.prepare(query).all(...tf.params) as Array<{ yearStr: string; income: number; expense: number }>;
  },

  getYearlyInvoicedGrouped(activeTenantId?: string | null) {
    const tf = buildTenantFilter(activeTenantId);
    const query = `
      SELECT strftime('%Y', date) as yearStr, COALESCE(SUM(total), 0) as total
      FROM invoices
      WHERE deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tf.sql}
      GROUP BY yearStr
      ORDER BY yearStr ASC
    `;
    return db.prepare(query).all(...tf.params) as Array<{ yearStr: string; total: number }>;
  },

  getForecastMetrics(
    userId: string,
    role: string,
    netTreasury: number,
    averageMonthlyExpenses: number,
    totalPaidRevenue: number,
    pendingRevenue: number,
    tenantId?: string | null,
    customBounds?: { start: string; end: string }
  ): ForecastMetrics {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId, 'i');
    const tfQuotes = buildTenantFilter(activeTenantId, 'q');

    // Expected inflows within next 30 days: unpaid/partially paid invoices maturing in [now, now+30d]
    let inflowsQuery = `
      SELECT COALESCE(ROUND(SUM(
        MAX(0, i.total -
          COALESCE((SELECT SUM(amount) FROM payments WHERE invoiceId = i.id AND deletedAt IS NULL), 0) -
          COALESCE((SELECT SUM(total) FROM credit_notes WHERE invoiceId = i.id AND (deletedAt IS NULL OR deletedAt = '')) , 0)
        )
      ), 0), 0) as total
      FROM invoices i
      WHERE i.deletedAt IS NULL
        AND UPPER(i.status) IN ('UNPAID', 'PARTIALLY_PAID', 'PARTIAL', 'OVERDUE', 'PENDING', 'SENT', 'OPEN')
        AND date(i.dueDate) >= date('now', 'localtime')
        AND date(i.dueDate) <= date('now', 'localtime', '+30 days')
        ${tf.sql}
    `;
    const inflowsParams: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'i.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      inflowsQuery += own.sql;
      inflowsParams.push(...own.params);
    }
    const inflowsRow = db.prepare(inflowsQuery).get(...inflowsParams) as DbTotal | undefined;
    const expectedInflows30d = inflowsRow?.total ?? 0;

    // Active pending quotes pipeline
    let quotesQuery = `
      SELECT
        COUNT(*) as pendingCount,
        COALESCE(ROUND(SUM(q.total), 0), 0) as totalTtc
      FROM quotes q
      WHERE UPPER(q.status) NOT IN ('CONVERTI', 'REFUSE', 'EXPIRE', 'EXPIRED', 'REJECTED', 'DRAFT', 'BROUILLON', 'INVOICED', 'ARCHIVED', 'CANCELLED')
        AND q.deletedAt IS NULL
        AND (q.validUntil IS NULL OR date(q.validUntil) >= date('now', 'localtime'))
        ${tfQuotes.sql}
    `;
    const quotesParams: unknown[] = [...tfQuotes.params];
    {
      const own = buildOwnershipFilter(role, userId, 'q.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      quotesQuery += own.sql;
      quotesParams.push(...own.params);
    }
    const quotesRow = db.prepare(quotesQuery).get(...quotesParams) as { pendingCount: number; totalTtc: number } | undefined;
    const totalPendingQuotesAmount = quotesRow?.totalTtc ?? 0;
    const weightedQuotesPipeline = Math.round(totalPendingQuotesAmount * 0.35);

    // Projected net cash at +30 days
    const projectedNetCash30d = netTreasury + expectedInflows30d + weightedQuotesPipeline - averageMonthlyExpenses;

    // Collection rate (%)
    const totalBilled = totalPaidRevenue + pendingRevenue;
    const collectionRate = totalBilled > 0 ? Math.min(100, Math.round((totalPaidRevenue / totalBilled) * 100)) : 100;

    // Quote conversion rate (%)
    let conversionQuery = `
      SELECT
        COALESCE(SUM(CASE WHEN UPPER(q.status) IN ('CONVERTI', 'INVOICED', 'ACCEPTED', 'ACCEPTE') THEN 1 ELSE 0 END), 0) as convertedCount,
        COUNT(*) as totalQuotes
      FROM quotes q
      WHERE q.deletedAt IS NULL AND UPPER(q.status) NOT IN ('DRAFT', 'BROUILLON')
      ${tfQuotes.sql}
    `;
    const conversionParams: unknown[] = [...tfQuotes.params];
    if (customBounds?.start && customBounds?.end) {
      conversionQuery += ' AND q.date >= ? AND q.date <= ?';
      conversionParams.push(customBounds.start, customBounds.end);
    }
    {
      const own = buildOwnershipFilter(role, userId, 'q.created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      conversionQuery += own.sql;
      conversionParams.push(...own.params);
    }
    const conversionRow = db.prepare(conversionQuery).get(...conversionParams) as { convertedCount: number; totalQuotes: number } | undefined;
    const totalQuotes = conversionRow?.totalQuotes ?? 0;
    const convertedCount = conversionRow?.convertedCount ?? 0;
    const quoteConversionRate = totalQuotes > 0 ? Math.min(100, Math.round((convertedCount / totalQuotes) * 100)) : 0;

    return {
      expectedInflows30d,
      weightedQuotesPipeline,
      totalPendingQuotesAmount,
      projectedNetCash30d,
      collectionRate,
      quoteConversionRate,
    };
  },

  getStockMetrics(userId: string, role: string, tenantId?: string | null): StockDashboardMetrics {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    const countsRow = db.prepare(`
      SELECT
        COUNT(*) as trackedCount,
        COALESCE(SUM(CASE WHEN stockQuantity <= minStockAlert AND stockQuantity > 0 THEN 1 ELSE 0 END), 0) as lowStockCount,
        COALESCE(SUM(CASE WHEN stockQuantity <= 0 THEN 1 ELSE 0 END), 0) as outOfStockCount,
        COALESCE(ROUND(SUM(CASE WHEN stockQuantity > 0 THEN stockQuantity * unitPrice ELSE 0 END), 0), 0) as totalStockValue
      FROM services
      WHERE trackStock = 1 AND deletedAt IS NULL${tf.sql}
    `).get(...tf.params) as {
      trackedCount: number;
      lowStockCount: number;
      outOfStockCount: number;
      totalStockValue: number;
    } | undefined;

    const lowStockItems = db.prepare(`
      SELECT id, name, COALESCE(stockItemName, name) as physicalTitle, stockQuantity, minStockAlert, unitPrice
      FROM services
      WHERE trackStock = 1 AND deletedAt IS NULL${tf.sql}
      ORDER BY
        CASE
          WHEN stockQuantity <= 0 THEN 0
          WHEN stockQuantity <= minStockAlert THEN 1
          ELSE 2
        END ASC,
        stockQuantity ASC
      LIMIT 5
    `).all(...tf.params) as Array<{
      id: string;
      name: string;
      physicalTitle: string;
      stockQuantity: number;
      minStockAlert: number;
      unitPrice: number;
    }>;

    return {
      trackedCount: countsRow?.trackedCount ?? 0,
      lowStockCount: countsRow?.lowStockCount ?? 0,
      outOfStockCount: countsRow?.outOfStockCount ?? 0,
      totalStockValue: countsRow?.totalStockValue ?? 0,
      lowStockItems,
    };
  },

  getQuotesPipelineDetails(userId: string, role: string, tenantId?: string | null): QuotesPipelineMetrics {
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    let query = `
      SELECT
        COUNT(*) as count,
        COALESCE(ROUND(SUM(total), 0), 0) as ttc,
        COALESCE(ROUND(SUM(subtotal), 0), 0) as ht
      FROM quotes
      WHERE UPPER(status) NOT IN ('CONVERTI', 'REFUSE', 'EXPIRE', 'EXPIRED', 'REJECTED', 'DRAFT', 'BROUILLON', 'INVOICED', 'ARCHIVED', 'CANCELLED')
        AND deletedAt IS NULL
        AND (validUntil IS NULL OR date(validUntil) >= date('now', 'localtime'))
        ${tf.sql}
    `;
    const params: unknown[] = [...tf.params];
    {
      const own = buildOwnershipFilter(role, userId, 'created_by'); // E2 : opérateur → ses documents ; rôle non reconnu → aucun
      query += own.sql;
      params.push(...own.params);
    }
    const row = db.prepare(query).get(...params) as { count: number; ttc: number; ht: number } | undefined;
    return {
      count: row?.count ?? 0,
      ttc: row?.ttc ?? 0,
      ht: row?.ht ?? 0,
    };
  }
};
