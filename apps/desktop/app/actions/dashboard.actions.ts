"use server";

import db from '@/lib/db';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { LedgerRepository } from '@/lib/repositories/LedgerRepository';
import { getSession } from '@/lib/api/auth';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import { dashboardMetricsQuerySchema } from '@/lib/validations';
import type { DashboardMetricsResponse, DashboardQueryParams, CashflowPoint } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';
import { formatAuditAuthor, formatAuditShortDateTimeFr, formatAuditDetails, cleanDocumentNumbersInText } from '@/lib/utils/auditFormatter';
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
import { getLocalTodayIso } from '@/lib/utils';
import { AUDIT_PAGE_SIZE, auditCacheKey } from '@/lib/utils/audit-view';
import { DEFAULT_LEDGER_VIEW, ledgerCacheKey, toLedgerFilters } from '@/lib/utils/ledger';
import type { LedgerFacets } from '@/lib/repositories/LedgerRepository';
import {
  buildDashboardSeries,
  fromFirstActivity,
  growthPercent,
  periodSql,
  resolveDashboardPeriod,
  trailingYearBounds,
  type DashboardSeriesPoint,
  type PeriodBounds,
  type SeriesBucket,
} from '@/lib/utils/dashboard-period';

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

    // ADR-0106 : une période = un intervalle de dates explicite (date locale), le MÊME pour les indicateurs, les
    // classements et les graphiques. Voir lib/utils/dashboard-period.ts.
    const todayIso = getLocalTodayIso();
    const period = resolveDashboardPeriod(isCustom ? 'custom' : validatedRange ?? 'month', customBounds, todayIso);
    const pDateFilter = periodSql('p.date', period.current);
    const pPrevDateFilter = period.previous ? periodSql('p.date', period.previous) : '1=0';
    const iDateFilter = periodSql('i.date', period.current);
    const periodBounds = period.current ?? undefined;

    const totalRevenue = MetricsRepository.getTotalRevenue(effectiveUserId, session.role, pDateFilter, activeTenantId);
    const currentRevTotal = totalRevenue;
    const prevRevTotal = MetricsRepository.getTotalRevenue(effectiveUserId, session.role, pPrevDateFilter, activeTenantId);

    const growth = prevRevTotal > 0
      ? ((currentRevTotal - prevRevTotal) / prevRevTotal * 100).toFixed(1)
      : (currentRevTotal > 0 ? "100.0" : "0.0");

    const pendingRevenue = MetricsRepository.getPendingRevenue(effectiveUserId, session.role, "1=1", activeTenantId, true);
    // Taux de recouvrement : encaissé sur la période, rapporté au même périmètre (et non au total des créances).
    const periodPendingRevenue = periodBounds
      ? MetricsRepository.getPendingRevenue(effectiveUserId, session.role, iDateFilter, activeTenantId, true)
      : pendingRevenue;
    const overdueRevenue = MetricsRepository.getOverdueRevenue(effectiveUserId, session.role, activeTenantId);

    const counts = MetricsRepository.getInvoiceCounts(
      effectiveUserId,
      session.role,
      periodBounds ? 'custom' : 'all',
      activeTenantId,
      periodBounds
    );
    const quotesPipeline = MetricsRepository.getQuotesPipelineDetails(effectiveUserId, session.role, activeTenantId);
    const topClients = MetricsRepository.getTopClients(effectiveUserId, session.role, activeTenantId, periodBounds);
    const userPerformance = MetricsRepository.getUserPerformance(session.role, activeTenantId, periodBounds);

    // 1. Indicateurs Livre des Comptes (ledgerSummary)
    const ledgerSummary = MetricsRepository.getLedgerSummary(effectiveUserId, session.role, pDateFilter, activeTenantId);
    const previousExpenses = period.previous
      ? MetricsRepository.getLedgerSummary(effectiveUserId, session.role, pPrevDateFilter, activeTenantId).totalOut
      : null;

    // 2. Prévisions Financières & Ratios (forecastMetrics)
    // ADR-0102 : la projection à +30 jours part de la trésorerie ACTUELLE (toutes écritures), pas du solde de la
    // période affichée — sinon la même prévision variait selon le filtre (30 jours, année, 2023–2026).
    const cashPosition = MetricsRepository.getLedgerSummary(effectiveUserId, session.role, '1=1', activeTenantId);
    // Répartition par mode de règlement : seulement si elle retombe sur la trésorerie affichée (celle-ci se rabat sur
    // les paiements quand le livre ne contient encore aucune recette).
    const byMethod = activeTenantId ? LedgerRepository.getSummary({ tenantId: activeTenantId }).byPaymentMethod : {};
    const methodsTotal = Object.values(byMethod).reduce((sum, amount) => sum + amount, 0);
    const methodsMatch = Object.keys(byMethod).length > 0 && Math.abs(methodsTotal - cashPosition.netTreasury) < 1;
    const forecastMetrics = MetricsRepository.getForecastMetrics(
      effectiveUserId,
      session.role,
      cashPosition.netTreasury,
      ledgerSummary.averageMonthlyExpenses,
      totalRevenue,
      periodPendingRevenue,
      activeTenantId,
      periodBounds
    );

    // 3. Indicateurs Gestion de Stock (stockMetrics)
    const stockMetrics = MetricsRepository.getStockMetrics(effectiveUserId, session.role, activeTenantId);

    // 4. Séries temporelles (revenueData & cashflowSeries)
    const readSeries = (bounds: PeriodBounds, bucket: SeriesBucket) => {
      const reader = bucket === 'year'
        ? MetricsRepository.getRangeYearlySeries
        : bucket === 'month'
          ? MetricsRepository.getRangeMonthlySeries
          : MetricsRepository.getRangeDailySeries;
      return reader(effectiveUserId, session.role, bounds.start, bounds.end, activeTenantId);
    };
    let series: DashboardSeriesPoint[];
    if (period.current) {
      series = buildDashboardSeries(period.current, period.bucket, readSeries(period.current, period.bucket), todayIso);
    } else {
      // Toutes les années : l'intervalle vient des données (la liste 2023–2026 était écrite en dur et aurait ignoré
      // 2027). Une seule année d'activité est tracée mois par mois, un point unique ne dessinant aucune courbe.
      const yearly = readSeries({ start: '0001-01-01', end: '9999-12-31' }, 'year');
      const years = [...yearly.payments, ...yearly.ledger, ...yearly.invoiced]
        .map((r) => String(r.keyStr ?? ''))
        .filter((k) => /^\d{4}$/.test(k))
        .sort();
      const currentYear = todayIso.slice(0, 4);
      const first = years[0] ?? currentYear;
      const last = years.length > 0 && years[years.length - 1] > currentYear ? years[years.length - 1] : currentYear;
      const bounds = { start: `${first}-01-01`, end: `${last}-12-31` };
      series = first === last
        ? buildDashboardSeries(bounds, 'month', readSeries(bounds, 'month'), todayIso)
        : buildDashboardSeries(bounds, 'year', yearly, todayIso);
    }
    const revenueData = series.map((p) => ({ date: p.date, revenue: p.revenue, label: p.label, value: p.revenue }));
    const cashflowSeries: Array<CashflowPoint> = series;
    // Jour par jour, les montants sont trop espacés pour montrer une tendance : douze mois glissants l'accompagnent.
    const trend = trailingYearBounds(todayIso);
    const trendSeries: Array<CashflowPoint> | undefined = period.bucket === 'day'
      ? fromFirstActivity(buildDashboardSeries(trend, 'month', readSeries(trend, 'month'), todayIso))
      : undefined;

    const paymentDistribution = MetricsRepository.getPaymentMethodDistribution(
      effectiveUserId,
      session.role,
      activeTenantId,
      pDateFilter,
      periodBounds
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
      if (log.details) humanAction = formatAuditDetails(log.details).humanText;
      humanAction = cleanDocumentNumbersInText(humanAction);
      return {
        id: log.id,
        action: humanAction,
        client: formatAuditAuthor(log.userName),
        time: timeStr,
        at: log.createdAt,
        kind: log.action,
        entity: log.entityType,
      };
    });

    const response: DashboardMetricsResponse = {
      totalRevenue,
      growth,
      growthPercent: period.previous ? growthPercent(currentRevTotal, prevRevTotal) : null,
      previousRevenue: period.previous ? prevRevTotal : null,
      previousExpenses,
      cashPosition: { total: cashPosition.netTreasury, ...(methodsMatch ? { byMethod } : {}) },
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
      trendSeries,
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
 * référentiels, documents, métriques du tableau de bord (30 jours, trimestre, année, toutes les années),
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
    facets?: LedgerFacets | null;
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

    const ledgerView = DEFAULT_LEDGER_VIEW();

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
      getLedgerViewDataAction(toLedgerFilters(ledgerView)).catch(() => ({ success: false, data: null })),
      Permissions.manageUsers(session.role) ? getUsers().catch(() => ({ success: false, data: [] })) : Promise.resolve({ success: true, data: [] }),
      Permissions.viewAuditLog(session.role) ? getPaginatedAuditLogs(1, AUDIT_PAGE_SIZE, '', 'ALL', 'ALL', 'desc').catch(() => ({ success: false, data: null })) : Promise.resolve({ success: false, data: null }),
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
          cacheKey: ledgerCacheKey(ledgerView),
          entries: ledgerRes.data.entries,
          summary: ledgerRes.data.summary,
          facets: ledgerRes.data.facets,
        } : null,
        users: (usersRes.success && usersRes.data) ? usersRes.data : [],
        initialAudit: (auditRes.success && auditRes.data) ? {
          cacheKey: auditCacheKey({ page: 1 }),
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
