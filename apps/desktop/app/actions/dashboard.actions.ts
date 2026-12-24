"use server";

import db from '@/lib/db';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { getSession } from '@/lib/api/auth';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { dashboardMetricsQuerySchema } from '@/lib/validations';
import type { DashboardMetricsResponse, DashboardQueryParams, CashflowPoint } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';
import { formatAuditShortDateTimeFr, formatAuditDetails, cleanDocumentNumbersInText } from '@/lib/utils/auditFormatter';
import { getClients } from '@/app/actions/client.actions';
import { getServices } from '@/app/actions/service.actions';
import { getSettings } from '@/app/actions/settings.actions';
import { getCreditNotes } from '@/app/actions/credit-note.actions';
import { getQuotes } from '@/app/actions/quote.actions';
import { getInvoices } from '@/app/actions/invoice.actions';
import { getPayments } from '@/app/actions/payment.actions';
import { getStockCatalog, getLowStockAlerts } from '@/app/actions/stock.actions';
import { getLedgerViewDataAction } from '@/app/actions/ledger.actions';
import { getUsers } from '@/app/actions/user.actions';
import { getPaginatedAuditLogs } from '@/app/actions/audit.actions';
import { Permissions } from '@/lib/permissions';

export async function getDashboardMetrics(
  range: string = 'month',
  customStartDate?: string,
  customEndDate?: string
): Promise<ActionResponse<DashboardMetricsResponse>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Non authentifié' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    // Lot L3 (ADR-0100, RB-07) : plus aucun repli sur un autre utilisateur (adresse e-mail, premier administrateur).
    // getSession relit deja l'utilisateur en base (lot L2) ; seul l'utilisateur de la session est utilise.
    const user = db.prepare('SELECT id FROM users WHERE id = ? AND deletedAt IS NULL').get(session.userId) as { id: string } | undefined;
    if (!user) return { success: false, error: 'Utilisateur introuvable' };
    const effectiveUserId = user.id;

    const isCustom = range === 'custom';
    let validatedRange: DashboardQueryParams['range'] = 'month';
    let customBounds: { start: string; end: string } | undefined;

    if (isCustom) {
      const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
      if (!customStartDate || !customEndDate || !dateRegex.test(customStartDate) || !dateRegex.test(customEndDate)) {
        return { success: false, error: 'Plage de dates personnalisée invalide' };
      }
      const [startStr, endStr] = customStartDate <= customEndDate
        ? [customStartDate, customEndDate]
        : [customEndDate, customStartDate];
      customBounds = { start: startStr, end: endStr };
    } else {
      const validation = dashboardMetricsQuerySchema.safeParse({ range });
      if (!validation.success) {
        return { success: false, error: 'Paramètres invalides' };
      }
      validatedRange = validation.data.range;
    }

    const activeTenantId = resolveActiveTenantId(effectiveUserId, session.tenantId);

    let pDateFilter = "p.date >= date('now', '-30 days')";
    let pPrevDateFilter = "p.date >= date('now', '-60 days') AND p.date < date('now', '-30 days')";
    let iDateFilter = "i.date >= date('now', '-30 days')";

    if (isCustom && customBounds) {
      pDateFilter = `p.date >= '${customBounds.start}' AND p.date <= '${customBounds.end}'`;
      pPrevDateFilter = "1=0";
      iDateFilter = `i.date >= '${customBounds.start}' AND i.date <= '${customBounds.end}'`;
    } else if (validatedRange === 'quarter') {
      pDateFilter = "p.date >= date('now', '-3 months')";
      pPrevDateFilter = "p.date >= date('now', '-6 months') AND p.date < date('now', '-3 months')";
      iDateFilter = "i.date >= date('now', '-3 months')";
    } else if (validatedRange === 'year') {
      pDateFilter = "strftime('%Y', p.date) = strftime('%Y', 'now')";
      pPrevDateFilter = "strftime('%Y', p.date) = strftime('%Y', 'now', '-1 year')";
      iDateFilter = "strftime('%Y', i.date) = strftime('%Y', 'now')";
    } else if (validatedRange === 'all') {
      pDateFilter = "1=1";
      pPrevDateFilter = "1=0";
      iDateFilter = "1=1";
    }

    const totalRevenue = MetricsRepository.getTotalRevenue(effectiveUserId, session.role, pDateFilter, activeTenantId);
    const currentRevTotal = totalRevenue;
    const prevRevTotal = MetricsRepository.getTotalRevenue(effectiveUserId, session.role, pPrevDateFilter, activeTenantId);

    const growth = prevRevTotal > 0
      ? ((currentRevTotal - prevRevTotal) / prevRevTotal * 100).toFixed(1)
      : (currentRevTotal > 0 ? "100.0" : "0.0");

    const pendingRevenue = MetricsRepository.getPendingRevenue(effectiveUserId, session.role, "1=1", activeTenantId, true);
    const periodPendingRevenue = isCustom
      ? MetricsRepository.getPendingRevenue(effectiveUserId, session.role, iDateFilter, activeTenantId, true)
      : pendingRevenue;
    const overdueRevenue = MetricsRepository.getOverdueRevenue(effectiveUserId, session.role, activeTenantId);

    const counts = MetricsRepository.getInvoiceCounts(
      effectiveUserId,
      session.role,
      isCustom ? 'custom' : validatedRange,
      activeTenantId,
      customBounds
    );
    const quotesPipeline = MetricsRepository.getQuotesPipelineDetails(effectiveUserId, session.role, activeTenantId);
    const topClients = MetricsRepository.getTopClients(effectiveUserId, session.role, activeTenantId, customBounds);
    const userPerformance = MetricsRepository.getUserPerformance(session.role, activeTenantId, customBounds);

    // 1. Indicateurs Livre des Comptes (ledgerSummary)
    const ledgerSummary = MetricsRepository.getLedgerSummary(effectiveUserId, session.role, pDateFilter, activeTenantId);

    // 2. Prévisions Financières & Ratios (forecastMetrics)
    // ADR-0102 : la projection à +30 jours part de la trésorerie ACTUELLE (toutes écritures), pas du solde de la
    // période affichée — sinon la même prévision variait selon le filtre (30 jours, année, 2023–2026).
    const cashPosition = MetricsRepository.getLedgerSummary(effectiveUserId, session.role, '1=1', activeTenantId);
    const forecastMetrics = MetricsRepository.getForecastMetrics(
      effectiveUserId,
      session.role,
      cashPosition.netTreasury,
      ledgerSummary.averageMonthlyExpenses,
      totalRevenue,
      periodPendingRevenue,
      activeTenantId,
      customBounds
    );

    // 3. Indicateurs Gestion de Stock (stockMetrics)
    const stockMetrics = MetricsRepository.getStockMetrics(effectiveUserId, session.role, activeTenantId);

    // 4. Séries Temporelles Comparatives (revenueData & cashflowSeries)
    let revenueData: Array<{ date: string; revenue: number; label: string; value: number }> = [];
    let cashflowSeries: Array<CashflowPoint> = [];
    const allMonthsShort = ["Jan", "Fév", "Mar", "Avr", "Mai", "Juin", "Juil", "Août", "Sep", "Oct", "Nov", "Déc"];

    if (isCustom && customBounds) {
      const startObj = new Date(`${customBounds.start}T00:00:00`);
      const endObj = new Date(`${customBounds.end}T00:00:00`);
      const diffDays = Math.max(1, Math.round((endObj.getTime() - startObj.getTime()) / (1000 * 60 * 60 * 24)) + 1);

      if (diffDays <= 62) {
        const { payments, ledger, invoiced } = MetricsRepository.getRangeDailySeries(
          effectiveUserId,
          session.role,
          customBounds.start,
          customBounds.end,
          activeTenantId
        );
        const paymentsMap = new Map(payments.map(p => [p.keyStr, p.total]));
        const ledgerInMap = new Map(ledger.map(l => [l.keyStr, l.income]));
        const ledgerOutMap = new Map(ledger.map(l => [l.keyStr, l.expense]));
        const invoicedMap = new Map(invoiced.map(inv => [inv.keyStr, inv.total]));

        const cursor = new Date(startObj);
        while (cursor <= endObj) {
          const y = cursor.getFullYear();
          const m = String(cursor.getMonth() + 1).padStart(2, '0');
          const d = String(cursor.getDate()).padStart(2, '0');
          const dateStr = `${y}-${m}-${d}`;

          const pRev = paymentsMap.get(dateStr) || 0;
          const lIn = ledgerInMap.get(dateStr) || 0;
          const income = Math.max(lIn, pRev);
          const expense = ledgerOutMap.get(dateStr) || 0;
          const billedRev = invoicedMap.get(dateStr) || 0;
          const label = cursor.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

          revenueData.push({ date: dateStr, revenue: billedRev, label, value: billedRev });
          cashflowSeries.push({ date: dateStr, label, income, expense, revenue: billedRev });
          cursor.setDate(cursor.getDate() + 1);
        }
      } else if (diffDays <= 730) {
        const { payments, ledger, invoiced } = MetricsRepository.getRangeMonthlySeries(
          effectiveUserId,
          session.role,
          customBounds.start,
          customBounds.end,
          activeTenantId
        );
        const paymentsMap = new Map(payments.map(p => [p.keyStr, p.total]));
        const ledgerInMap = new Map(ledger.map(l => [l.keyStr, l.income]));
        const ledgerOutMap = new Map(ledger.map(l => [l.keyStr, l.expense]));
        const invoicedMap = new Map(invoiced.map(inv => [inv.keyStr, inv.total]));

        const sameYear = startObj.getFullYear() === endObj.getFullYear();
        const now = new Date();
        const currentYear = now.getFullYear();
        const currentMonthIdx = now.getMonth();

        let y = startObj.getFullYear();
        let mIdx = startObj.getMonth();
        const endY = endObj.getFullYear();
        const endMIdx = endObj.getMonth();

        while (y < endY || (y === endY && mIdx <= endMIdx)) {
          const keyStr = `${y}-${String(mIdx + 1).padStart(2, '0')}`;
          const pRev = paymentsMap.get(keyStr) || 0;
          const lIn = ledgerInMap.get(keyStr) || 0;
          const income = Math.max(lIn, pRev);
          const expense = ledgerOutMap.get(keyStr) || 0;
          const billedRev = invoicedMap.get(keyStr) || 0;

          // Omit unelapsed future months in the current year when they have 0 activity
          const isFutureMonthInCurrentYear = y === currentYear && mIdx > currentMonthIdx && income === 0 && expense === 0 && billedRev === 0;
          if (!isFutureMonthInCurrentYear) {
            const label = sameYear ? allMonthsShort[mIdx] : `${allMonthsShort[mIdx]} ${String(y).slice(-2)}`;
            revenueData.push({ date: keyStr, revenue: billedRev, label, value: billedRev });
            cashflowSeries.push({ date: keyStr, label, income, expense, revenue: billedRev });
          }

          mIdx++;
          if (mIdx > 11) {
            mIdx = 0;
            y++;
          }
        }
      } else {
        const { payments, ledger, invoiced } = MetricsRepository.getRangeYearlySeries(
          effectiveUserId,
          session.role,
          customBounds.start,
          customBounds.end,
          activeTenantId
        );
        const paymentsMap = new Map(payments.map(p => [p.keyStr, p.total]));
        const ledgerInMap = new Map(ledger.map(l => [l.keyStr, l.income]));
        const ledgerOutMap = new Map(ledger.map(l => [l.keyStr, l.expense]));
        const invoicedMap = new Map(invoiced.map(inv => [inv.keyStr, inv.total]));

        for (let y = startObj.getFullYear(); y <= endObj.getFullYear(); y++) {
          const yr = String(y);
          const pRev = paymentsMap.get(yr) || 0;
          const lIn = ledgerInMap.get(yr) || 0;
          const income = Math.max(lIn, pRev);
          const expense = ledgerOutMap.get(yr) || 0;
          const billedRev = invoicedMap.get(yr) || 0;

          revenueData.push({ date: yr, revenue: billedRev, label: yr, value: billedRev });
          cashflowSeries.push({ date: yr, label: yr, income, expense, revenue: billedRev });
        }
      }
    } else if (validatedRange === 'month') {
      const startDate = new Date();
      startDate.setDate(startDate.getDate() - 29);
      const startDateStr = startDate.toISOString().split('T')[0];

      const paymentsGrouped = MetricsRepository.getDailyRevenueGrouped(effectiveUserId, session.role, startDateStr, activeTenantId);
      const paymentsMap = new Map(paymentsGrouped.map(p => [p.date, p.total]));

      const ledgerGrouped = MetricsRepository.getDailyLedgerGrouped(startDateStr, activeTenantId);
      const ledgerInMap = new Map(ledgerGrouped.map(l => [l.date, l.income]));
      const ledgerOutMap = new Map(ledgerGrouped.map(l => [l.date, l.expense]));

      const invoicedGrouped = MetricsRepository.getDailyInvoicedGrouped(startDateStr, activeTenantId);
      const invoicedMap = new Map(invoicedGrouped.map(inv => [inv.date, inv.total]));

      for (let i = 29; i >= 0; i--) {
        const date = new Date();
        date.setDate(date.getDate() - i);
        const dateStr = date.toISOString().split('T')[0];

        const pRev = paymentsMap.get(dateStr) || 0;
        const lIn = ledgerInMap.get(dateStr) || 0;
        const income = Math.max(lIn, pRev);
        const expense = ledgerOutMap.get(dateStr) || 0;
        const billedRev = invoicedMap.get(dateStr) || 0;
        const label = date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });

        revenueData.push({ date: dateStr, revenue: billedRev, label, value: billedRev });
        cashflowSeries.push({
          date: dateStr,
          label,
          income,
          expense,
          revenue: billedRev,
        });
      }
    } else if (validatedRange === 'quarter') {
      const now = new Date();
      const startDate = new Date(now);
      startDate.setDate(startDate.getDate() - (12 * 7));
      const startDateStr = startDate.toISOString().split('T')[0];

      const paymentsGrouped = MetricsRepository.getDailyRevenueGrouped(effectiveUserId, session.role, startDateStr, activeTenantId);
      const paymentsMap = new Map(paymentsGrouped.map(p => [p.date, p.total]));

      const ledgerGrouped = MetricsRepository.getDailyLedgerGrouped(startDateStr, activeTenantId);
      const ledgerInMap = new Map(ledgerGrouped.map(l => [l.date, l.income]));
      const ledgerOutMap = new Map(ledgerGrouped.map(l => [l.date, l.expense]));

      const invoicedGrouped = MetricsRepository.getDailyInvoicedGrouped(startDateStr, activeTenantId);
      const invoicedMap = new Map(invoicedGrouped.map(inv => [inv.date, inv.total]));

      // 12 points hebdomadaires glissants sur le trimestre (84-90 jours) pour une courbe fluide, dense et analytique
      for (let w = 11; w >= 0; w--) {
        const endD = new Date(now);
        endD.setDate(endD.getDate() - (w * 7));
        const startD = new Date(endD);
        startD.setDate(startD.getDate() - 6);

        let weekIncome = 0;
        let weekExpense = 0;
        let weekBilled = 0;

        const cursor = new Date(startD);
        while (cursor <= endD) {
          const dStr = cursor.toISOString().split('T')[0];
          const pRev = paymentsMap.get(dStr) || 0;
          const lIn = ledgerInMap.get(dStr) || 0;
          weekIncome += Math.max(lIn, pRev);
          weekExpense += ledgerOutMap.get(dStr) || 0;
          weekBilled += invoicedMap.get(dStr) || 0;
          cursor.setDate(cursor.getDate() + 1);
        }

        const label = endD.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
        const dateKey = endD.toISOString().split('T')[0];

        revenueData.push({
          date: dateKey,
          revenue: weekBilled,
          label,
          value: weekBilled,
        });

        cashflowSeries.push({
          date: dateKey,
          label,
          income: weekIncome,
          expense: weekExpense,
          revenue: weekBilled,
        });
      }
    } else if (validatedRange === 'all') {
      const paymentsGrouped = MetricsRepository.getYearlyRevenueGrouped(effectiveUserId, session.role, activeTenantId);
      const paymentsMap = new Map(paymentsGrouped.map(p => [p.yearStr, p.total]));

      const ledgerGrouped = MetricsRepository.getYearlyLedgerGrouped(activeTenantId);
      const ledgerInMap = new Map(ledgerGrouped.map(l => [l.yearStr, l.income]));
      const ledgerOutMap = new Map(ledgerGrouped.map(l => [l.yearStr, l.expense]));

      const invoicedGrouped = MetricsRepository.getYearlyInvoicedGrouped(activeTenantId);
      const invoicedMap = new Map(invoicedGrouped.map(inv => [inv.yearStr, inv.total]));

      const years = ["2023", "2024", "2025", "2026"];
      years.forEach((yr) => {
        const pRev = paymentsMap.get(yr) || 0;
        const lIn = ledgerInMap.get(yr) || 0;
        const income = Math.max(lIn, pRev);
        const expense = ledgerOutMap.get(yr) || 0;
        const billedRev = invoicedMap.get(yr) || 0;

        revenueData.push({
          date: yr,
          revenue: billedRev,
          label: yr,
          value: billedRev,
        });

        cashflowSeries.push({
          date: yr,
          label: yr,
          income,
          expense,
          revenue: billedRev,
        });
      });
    } else {
      const paymentsGrouped = MetricsRepository.getMonthlyRevenueGrouped(effectiveUserId, session.role, activeTenantId);
      const paymentsMap = new Map(paymentsGrouped.map(p => [p.monthStr, p.total]));

      const ledgerGrouped = MetricsRepository.getMonthlyLedgerGrouped(activeTenantId);
      const ledgerInMap = new Map(ledgerGrouped.map(l => [l.monthStr, l.income]));
      const ledgerOutMap = new Map(ledgerGrouped.map(l => [l.monthStr, l.expense]));

      const invoicedGrouped = MetricsRepository.getMonthlyInvoicedGrouped(activeTenantId);
      const invoicedMap = new Map(invoicedGrouped.map(inv => [inv.monthStr, inv.total]));

      const now = new Date();
      const maxMonthIndex = now.getMonth();
      const elapsedMonths = allMonthsShort.slice(0, maxMonthIndex + 1);

      elapsedMonths.forEach((m, i) => {
        const monthStr = String(i + 1).padStart(2, '0');
        const pRev = paymentsMap.get(monthStr) || 0;
        const lIn = ledgerInMap.get(monthStr) || 0;
        const income = Math.max(lIn, pRev);
        const expense = ledgerOutMap.get(monthStr) || 0;
        const billedRev = invoicedMap.get(monthStr) || 0;
        const dateKey = `${i + 1}/${now.getFullYear()}`;

        revenueData.push({
          date: dateKey,
          revenue: billedRev,
          label: m,
          value: billedRev,
        });

        cashflowSeries.push({
          date: dateKey,
          label: m,
          income,
          expense,
          revenue: billedRev,
        });
      });
    }

    const paymentDistribution = MetricsRepository.getPaymentMethodDistribution(
      effectiveUserId,
      session.role,
      activeTenantId,
      pDateFilter,
      customBounds
    );
    const paymentMethods = paymentDistribution.methods;
    const paymentMethodData = paymentMethods.map((m) => ({
      method: m.method,
      amount: m.amount,
      percentage: m.percentage,
      count: m.count,
    }));

    const recentLogs = MetricsRepository.getRecentActivity(effectiveUserId, session.role, activeTenantId);
    const activityTimeline = recentLogs.map(log => {
      const timeStr = formatAuditShortDateTimeFr(log.createdAt);
      let humanAction = log.action;
      if (log.details) {
        try {
          const parsed = JSON.parse(log.details);
          if (parsed.action === 'FIRST_RUN_SETUP') {
            humanAction = `Initialisation de l'espace (${parsed.companyName || 'Structure'})`;
          } else {
            humanAction = formatAuditDetails(log.details).humanText;
          }
        } catch {
          humanAction = formatAuditDetails(log.details).humanText;
        }
      }
      humanAction = cleanDocumentNumbersInText(humanAction);
      return { id: log.id, action: humanAction, client: log.userName || 'Système', time: timeStr };
    });

    const response: DashboardMetricsResponse = {
      totalRevenue,
      growth,
      pendingRevenue,
      overdueRevenue,
      ...counts,
      pendingQuotesCount: quotesPipeline.count,
      topClients,
      userPerformance,
      revenueData,
      paymentMethodData,
      paymentMethods,
      activityTimeline,
      ledgerSummary,
      cashflowSeries,
      forecastMetrics,
      stockMetrics,
      quotesPipelineAmount: quotesPipeline,
      pendingQuotesAmount: quotesPipeline.ttc,
    };

    return { success: true, data: response };
  } catch (error) {
    console.error('[Action getDashboardMetrics] Error:', error);
    return { success: false, error: 'Failed to compute dashboard metrics' };
  }
}

/**
 * Bootstrap applicatif unifié (1 seul aller-retour IPC/HTTP au lieu de 10+).
 * Charge de manière synchrone/atomique dans SQLite (en < 20ms) l'ensemble des
 * référentiels, documents, métriques du tableau de bord (30j + année + 2023-2026),
 * écritures du livre de comptes du mois courant, stock, utilisateurs et journal d'audit.
 */
export async function getInitialAppBootstrap(): Promise<ActionResponse<{
  clients: any[];
  services: any[];
  settings: any;
  creditNotes: any[];
  quotes: any[];
  invoices: any[];
  payments: any[];
  stockCatalog: any[];
  lowStockAlerts: any[];
  dashboardMetrics: DashboardMetricsResponse | null;
  dashboardByRange: Record<string, DashboardMetricsResponse>;
  initialLedger: {
    cacheKey: string;
    entries: any[];
    summary: any;
  } | null;
  users: any[];
  initialAudit: {
    cacheKey: string;
    logs: any[];
    totalCount: number;
  } | null;
}>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Non authentifié' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const currentMonth = new Date().toISOString().slice(0, 7);
    const ledgerCacheKey = `${currentMonth}_NONE_ALL_Toutes les catégories_`;

    const [
      clientsRes,
      servicesRes,
      settingsRes,
      creditNotesRes,
      quotesRes,
      invoicesRes,
      paymentsRes,
      stockCatalogRes,
      lowStockRes,
      dashMonthRes,
      dashQuarterRes,
      dashYearRes,
      dashAllRes,
      ledgerRes,
      usersRes,
      auditRes,
    ] = await Promise.all([
      getClients().catch(() => ({ success: false, data: [] })),
      getServices().catch(() => ({ success: false, data: [] })),
      getSettings().catch(() => ({ success: false, data: null })),
      getCreditNotes().catch(() => ({ success: false, data: [] })),
      getQuotes().catch(() => ({ success: false, data: [] })),
      getInvoices().catch(() => ({ success: false, data: [] })),
      getPayments().catch(() => ({ success: false, data: [] })),
      getStockCatalog().catch(() => ({ success: false, data: [] })),
      getLowStockAlerts().catch(() => ({ success: false, data: [] })),
      getDashboardMetrics('month').catch(() => ({ success: false, data: null })),
      getDashboardMetrics('quarter').catch(() => ({ success: false, data: null })),
      getDashboardMetrics('year').catch(() => ({ success: false, data: null })),
      getDashboardMetrics('all').catch(() => ({ success: false, data: null })),
      getLedgerViewDataAction({ month: currentMonth }).catch(() => ({ success: false, data: null })),
      Permissions.manageUsers(session.role) ? getUsers().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: true, data: [] }),
      Permissions.viewAuditLog(session.role) ? getPaginatedAuditLogs(1, 10, '', 'ALL', 'ALL', 'desc').catch(() => ({ success: false, data: null })) : Promise.resolve({ success: false, data: null }),
    ]);

    const dashboardByRange: Record<string, DashboardMetricsResponse> = {};
    if (dashMonthRes.success && dashMonthRes.data) dashboardByRange['month'] = dashMonthRes.data;
    if (dashQuarterRes.success && dashQuarterRes.data) dashboardByRange['quarter'] = dashQuarterRes.data;
    if (dashYearRes.success && dashYearRes.data) dashboardByRange['year'] = dashYearRes.data;
    if (dashAllRes.success && dashAllRes.data) dashboardByRange['all'] = dashAllRes.data;

    return {
      success: true,
      data: {
        clients: (clientsRes.success && clientsRes.data) ? clientsRes.data : [],
        services: (servicesRes.success && servicesRes.data) ? servicesRes.data : [],
        settings: (settingsRes.success && settingsRes.data) ? settingsRes.data : null,
        creditNotes: (creditNotesRes.success && creditNotesRes.data) ? creditNotesRes.data : [],
        quotes: (quotesRes.success && quotesRes.data) ? quotesRes.data : [],
        invoices: (invoicesRes.success && invoicesRes.data) ? invoicesRes.data : [],
        payments: (paymentsRes.success && paymentsRes.data) ? paymentsRes.data : [],
        stockCatalog: (stockCatalogRes.success && stockCatalogRes.data) ? stockCatalogRes.data : [],
        lowStockAlerts: (lowStockRes.success && lowStockRes.data) ? lowStockRes.data : [],
        dashboardMetrics: (dashMonthRes.success && dashMonthRes.data) ? dashMonthRes.data : null,
        dashboardByRange,
        initialLedger: (ledgerRes.success && ledgerRes.data) ? {
          cacheKey: ledgerCacheKey,
          entries: ledgerRes.data.entries,
          summary: ledgerRes.data.summary,
        } : null,
        users: (usersRes.success && usersRes.data) ? usersRes.data : [],
        initialAudit: (auditRes.success && auditRes.data) ? {
          cacheKey: '1|10||ALL|ALL|desc',
          logs: auditRes.data.logs,
          totalCount: auditRes.data.totalCount,
        } : null,
      },
    };
  } catch (error) {
    console.error('[Action getInitialAppBootstrap] Error:', error);
    return { success: false, error: 'Failed to bootstrap app data' };
  }
}
