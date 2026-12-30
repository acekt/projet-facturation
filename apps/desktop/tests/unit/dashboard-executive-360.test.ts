import React from 'react';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import db from '@/lib/db';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { getDashboardMetrics } from '@/app/actions/dashboard.actions';
import { DashboardAdmin } from '@/components/dashboard/admin';
import { HeroLightProvider } from '@workspace/ui/components/photo-hero';
import { AnimatedNumber } from '@/lib/hooks/useAnimatedNumber';
import { useStore } from '@/lib/store';

vi.mock('@/app/actions/dashboard.actions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/app/actions/dashboard.actions')>();
  return {
    ...actual,
    getDashboardMetrics: vi.fn(actual.getDashboardMetrics),
  };
});

describe('Tableau de Bord Exécutif 360° (Graphiques Croisés, Prévisions, Stock & Trésorerie)', () => {
  const tenantId = 'tenant-dash-test';
  const adminId = 'admin-dash-360';

  beforeEach(() => {
    // Nettoyage préalable
    db.prepare("DELETE FROM ledger_entries WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM stock_movements WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM services WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM payments WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM credit_notes WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM invoices WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM quotes WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM clients WHERE tenant_id = ?").run(tenantId);
    db.prepare("DELETE FROM users WHERE id = ?").run(adminId);

    // Création de l'utilisateur admin
    db.prepare(`
      INSERT INTO users (id, name, email, username, password, role, is_active, tenant_id)
      VALUES (?, 'Admin 360', 'admin360@test.ga', 'admin360', 'hash', 'admin', 1, ?)
    `).run(adminId, tenantId);
  });

  it('1. calcule correctement les indicateurs du Livre des Comptes (ledgerSummary)', () => {
    const today = new Date().toISOString().split('T')[0];

    // Insertion d'entrées et sorties dans le livre des comptes
    db.prepare(`
      INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, created_by)
      VALUES 
        ('led-1', ?, ?, 'IN', 'Ventes', 'Encaissement client A', 500000, 'Virement Bancaire', ?),
        ('led-2', ?, ?, 'IN', 'Ventes', 'Encaissement client B', 300000, 'Airtel Money', ?),
        ('led-3', ?, ?, 'OUT', 'Loyer', 'Loyer bureaux', 250000, 'Virement Bancaire', ?),
        ('led-4', ?, ?, 'OUT', 'Fournitures', 'Papeterie', 50000, 'Espèces', ?)
    `).run(tenantId, today, adminId, tenantId, today, adminId, tenantId, today, adminId, tenantId, today, adminId);

    const summary = MetricsRepository.getLedgerSummary(adminId, 'admin', "date >= date('now', '-30 days')", tenantId);

    expect(summary.totalIn).toBe(800000);
    expect(summary.totalOut).toBe(300000);
    expect(summary.netTreasury).toBe(500000);
    expect(summary.averageMonthlyExpenses).toBe(100000); // 300000 / 3
  });

  it('2. calcule avec exactitude les métriques de stock (stockMetrics)', () => {
    // 3 articles suivis en stock : 1 normal, 1 sous seuil d'alerte, 1 en rupture
    db.prepare(`
      INSERT INTO services (id, tenant_id, name, stockItemName, unitPrice, trackStock, stockQuantity, minStockAlert, created_by)
      VALUES 
        ('srv-1', ?, 'Papier A4 80g', 'Rames Papier A4 Pro', 5000, 1, 50, 10, ?),
        ('srv-2', ?, 'Cartouche Encre Noire', 'Toner HP 85A', 45000, 1, 3, 5, ?),
        ('srv-3', ?, 'Clé USB 64Go', 'Flash Drive Kingston 64G', 12000, 1, 0, 5, ?),
        ('srv-4', ?, 'Service Conseil IT', NULL, 150000, 0, 0, 0, ?)
    `).run(tenantId, adminId, tenantId, adminId, tenantId, adminId, tenantId, adminId);

    const stockMetrics = MetricsRepository.getStockMetrics(adminId, 'admin', tenantId);

    expect(stockMetrics.trackedCount).toBe(3);
    expect(stockMetrics.lowStockCount).toBe(1); // srv-2 (3 <= 5 et > 0)
    expect(stockMetrics.outOfStockCount).toBe(1); // srv-3 (0 <= 0)
    // totalStockValue = (50 * 5000) + (3 * 45000) = 250000 + 135000 = 385000
    expect(stockMetrics.totalStockValue).toBe(385000);

    // Les articles sous surveillance doivent inclure en priorité la rupture et le stock faible
    expect(stockMetrics.lowStockItems.length).toBe(3);
    expect(stockMetrics.lowStockItems[0].id).toBe('srv-3'); // Rupture en 1er
    expect(stockMetrics.lowStockItems[1].id).toBe('srv-2'); // Alerte en 2nd
    expect(stockMetrics.lowStockItems[0].physicalTitle).toBe('Flash Drive Kingston 64G');
  });

  it('3. calcule les prévisions d encaissement à +30 jours nettes d avoirs et le pipeline devis pondéré', () => {
    const today = new Date().toISOString().split('T')[0];
    const dueDateIn15d = new Date(Date.now() + 15 * 86400000).toISOString().split('T')[0];
    const dueDateIn45d = new Date(Date.now() + 45 * 86400000).toISOString().split('T')[0];

    // Insertion des clients requis par la contrainte de clé étrangère
    db.prepare(`
      INSERT INTO clients (id, tenant_id, name, phone, created_by)
      VALUES 
        ('cli-1', ?, 'Client Alpha', '+24101000001', ?),
        ('cli-2', ?, 'Client Beta', '+24101000002', ?)
    `).run(tenantId, adminId, tenantId, adminId);

    // Facture 1 : échéance à +15 jours (dans la fenêtre de 30j), montant 400 000, acompte 100 000, avoir 50 000 => reste = 250 000
    db.prepare(`
      INSERT INTO invoices (id, tenant_id, number, clientId, clientName, date, dueDate, total, status, created_by)
      VALUES ('inv-f1', ?, 'FAC-2026-001', 'cli-1', 'Client Alpha', ?, ?, 400000, 'PARTIALLY_PAID', ?)
    `).run(tenantId, today, dueDateIn15d, adminId);

    db.prepare(`
      INSERT INTO payments (id, tenant_id, invoiceId, amount, paymentMethod, date, created_by)
      VALUES ('pay-f1', ?, 'inv-f1', 100000, 'Virement Bancaire', ?, ?)
    `).run(tenantId, today, adminId);

    db.prepare(`
      INSERT INTO credit_notes (id, tenant_id, invoiceId, clientId, number, reason, total, status, date, created_by)
      VALUES ('cn-f1', ?, 'inv-f1', 'cli-1', 'AV-2026-001', 'Remise', 50000, 'applied', ?, ?)
    `).run(tenantId, today, adminId);

    // Facture 2 : échéance à +45 jours (HORS fenêtre de 30j), montant 600 000
    db.prepare(`
      INSERT INTO invoices (id, tenant_id, number, clientId, clientName, date, dueDate, total, status, created_by)
      VALUES ('inv-f2', ?, 'FAC-2026-002', 'cli-2', 'Client Beta', ?, ?, 600000, 'UNPAID', ?)
    `).run(tenantId, today, dueDateIn45d, adminId);

    // Devis en attente : 1 actif de 2 000 000 TTC (subtotal 1 666 667 HT) et 1 expiré ou converti
    const validUntilFuture = new Date(Date.now() + 20 * 86400000).toISOString().split('T')[0];
    db.prepare(`
      INSERT INTO quotes (id, tenant_id, number, clientId, clientName, date, validUntil, subtotal, total, status, created_by)
      VALUES 
        ('quo-1', ?, 'DEV-2026-001', 'cli-1', 'Client Alpha', ?, ?, 1666667, 2000000, 'ENVOYE', ?),
        ('quo-2', ?, 'DEV-2026-002', 'cli-2', 'Client Beta', ?, ?, 500000, 600000, 'CONVERTI', ?)
    `).run(tenantId, today, validUntilFuture, adminId, tenantId, today, validUntilFuture, adminId);

    const pipeline = MetricsRepository.getQuotesPipelineDetails(adminId, 'admin', tenantId);
    expect(pipeline.count).toBe(1);
    expect(pipeline.ttc).toBe(2000000);

    const netTreasury = 1000000;
    const averageMonthlyExpenses = 300000;
    const forecast = MetricsRepository.getForecastMetrics(
      adminId,
      'admin',
      netTreasury,
      averageMonthlyExpenses,
      100000, // totalPaidRevenue
      250000 + 600000, // pendingRevenue
      tenantId
    );

    // Inflows 30j attendus = reste net d'avoirs de inv-f1 = 400 000 - 100 000 - 50 000 = 250 000
    expect(forecast.expectedInflows30d).toBe(250000);
    // Pipeline devis pondéré à 35% = 2 000 000 * 0.35 = 700 000
    expect(forecast.weightedQuotesPipeline).toBe(700000);
    // Atterrissage net à +30j = 1 000 000 + 250 000 + 700 000 - 300 000 = 1 650 000
    expect(forecast.projectedNetCash30d).toBe(1650000);
    // Taux de conversion devis : 1 converti sur 2 devis non-brouillons = 50%
    expect(forecast.quoteConversionRate).toBe(50);
  });

  it('4. calcule dynamiquement la répartition des modes de paiement selon la période temporelle demandée', () => {
    // Insérer des factures payées avec différents modes de paiement à différentes dates
    const today = new Date().toISOString().split('T')[0];
    const date15DaysAgo = new Date(Date.now() - 15 * 86400000).toISOString().split('T')[0];
    const date60DaysAgo = new Date(Date.now() - 60 * 86400000).toISOString().split('T')[0];
    const dateLastYear = '2025-06-15';

    // Client
    db.prepare(`
      INSERT INTO clients (id, tenant_id, name, phone, created_by)
      VALUES ('cli-pay', ?, 'Client Paiements', '+24101000099', ?)
    `).run(tenantId, adminId);

    // Factures pour lier les paiements
    db.prepare(`
      INSERT INTO invoices (id, tenant_id, number, clientId, clientName, date, dueDate, total, status, created_by)
      VALUES 
        ('inv-p1', ?, 'FAC-2026-P1', 'cli-pay', 'Client Paiements', ?, ?, 500000, 'PAID', ?),
        ('inv-p2', ?, 'FAC-2026-P2', 'cli-pay', 'Client Paiements', ?, ?, 300000, 'PAID', ?),
        ('inv-p3', ?, 'FAC-2026-P3', 'cli-pay', 'Client Paiements', ?, ?, 200000, 'PAID', ?),
        ('inv-p4', ?, 'FAC-2025-P4', 'cli-pay', 'Client Paiements', ?, ?, 1000000, 'PAID', ?)
    `).run(
      tenantId, date15DaysAgo, date15DaysAgo, adminId,
      tenantId, date15DaysAgo, date15DaysAgo, adminId,
      tenantId, date60DaysAgo, date60DaysAgo, adminId,
      tenantId, dateLastYear, dateLastYear, adminId
    );

    // Paiements :
    // - P1 (il y a 15 jours) : Virement 500 000
    // - P2 (il y a 15 jours) : Airtel Money 300 000
    // - P3 (il y a 60 jours, dans le trimestre mais hors 30 jours) : Chèque 200 000
    // - P4 (année dernière, 2025) : Espèces 1 000 000
    db.prepare(`
      INSERT INTO payments (id, tenant_id, invoiceId, amount, paymentMethod, date, created_by)
      VALUES 
        ('pay-1', ?, 'inv-p1', 500000, 'Virement Bancaire', ?, ?),
        ('pay-2', ?, 'inv-p2', 300000, 'Airtel Money', ?, ?),
        ('pay-3', ?, 'inv-p3', 200000, 'Chèque', ?, ?),
        ('pay-4', ?, 'inv-p4', 1000000, 'Espèces', ?, ?)
    `).run(
      tenantId, date15DaysAgo, adminId,
      tenantId, date15DaysAgo, adminId,
      tenantId, date60DaysAgo, adminId,
      tenantId, dateLastYear, adminId
    );

    // 1) Test 30 jours : Virement (500k) et Airtel Money (300k) uniquement => Total = 800 000
    const dist30d = MetricsRepository.getPaymentMethodDistribution(
      adminId,
      'admin',
      tenantId,
      "p.date >= date('now', '-30 days')"
    );
    expect(dist30d.totalAmount).toBe(800000);
    expect(dist30d.methods).toHaveLength(2);
    expect(dist30d.methods.map((m) => m.method)).toEqual(['Virement', 'Airtel Money']);
    expect(dist30d.methods.reduce((sum, m) => sum + m.percentage, 0)).toBe(100);

    // 2) Test Trimestre (90 jours) : Virement (500k) + Airtel (300k) + Chèque (200k) => Total = 1 000 000
    const distQuarter = MetricsRepository.getPaymentMethodDistribution(
      adminId,
      'admin',
      tenantId,
      "p.date >= date('now', '-3 months')"
    );
    expect(distQuarter.totalAmount).toBe(1000000);
    expect(distQuarter.methods).toHaveLength(3);
    expect(distQuarter.methods.map((m) => m.method)).toEqual(['Virement', 'Chèque', 'Airtel Money']);
    const virementQ = distQuarter.methods.find((m) => m.method === 'Virement');
    const airtelQ = distQuarter.methods.find((m) => m.method === 'Airtel Money');
    const chequeQ = distQuarter.methods.find((m) => m.method === 'Chèque');
    expect(virementQ?.percentage).toBe(50);
    expect(airtelQ?.percentage).toBe(30);
    expect(chequeQ?.percentage).toBe(20);
    expect(distQuarter.methods.reduce((sum, m) => sum + m.percentage, 0)).toBe(100);

    // 3) Test Tout (all / 2023-2026) : Inclut Espèces (1 000 000) de 2025 => Total = 2 000 000
    const distAll = MetricsRepository.getPaymentMethodDistribution(
      adminId,
      'admin',
      tenantId,
      "1=1"
    );
    expect(distAll.totalAmount).toBe(2000000);
    expect(distAll.methods).toHaveLength(4);
    const especesAll = distAll.methods.find((m) => m.method === 'Espèces');
    expect(especesAll?.amount).toBe(1000000);
    expect(especesAll?.percentage).toBe(50);
    expect(distAll.methods.reduce((sum, m) => sum + m.percentage, 0)).toBe(100);

    // 4) Vérification de la variation stricte entre les périodes
    expect(dist30d.totalAmount).not.toBe(distQuarter.totalAmount);
    expect(distQuarter.totalAmount).not.toBe(distAll.totalAmount);
    expect(dist30d.methods.length).not.toBe(distAll.methods.length);
  });
});

describe('Stabilité des Hooks React (DashboardAdmin loading -> loaded & AnimatedNumber)', () => {
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    globalThis.ResizeObserver = class MockResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;

    useStore.setState({
      isDataLoaded: false,
      dashboardMetrics: null,
      dashboardCache: {},
      invoices: [],
      payments: [],
      quotes: [],
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    globalThis.ResizeObserver = originalResizeObserver;
  });

  it('monte DashboardAdmin et passe de loading à loaded sans erreur de Hooks lors du changement d état', async () => {
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const loadedMetrics = {
      paidCount: 4,
      partiallyPaidCount: 1,
      unpaidCount: 2,
      pendingQuotesCount: 3,
      totalRevenue: 1500000,
      growth: '12',
      pendingRevenue: 250000,
      overdueRevenue: 50000,
      totalInvoicesCount: 7,
      revenueData: [
        { date: '2026-10-01', label: 'Oct', revenue: 600000, value: 600000 },
        { date: '2026-11-01', label: 'Nov', revenue: 900000, value: 900000 },
      ],
      cashflowSeries: [
        { date: '2026-10-01', label: 'Oct', income: 600000, expense: 150000, revenue: 600000 },
        { date: '2026-11-01', label: 'Nov', income: 900000, expense: 200000, revenue: 900000 },
      ],
      paymentMethods: [
        { method: 'Virement', amount: 1000000, percentage: 67, count: 3 },
        { method: 'Espèces', amount: 500000, percentage: 33, count: 1 },
      ],
      userPerformance: [{ name: 'Admin 360', docsCount: 4, totalRevenue: 1500000 }],
      topClients: [{ clientName: 'Client Alpha', totalRevenue: 1500000 }],
      activityTimeline: [],
      ledgerSummary: {
        totalIn: 1500000,
        totalOut: 350000,
        netTreasury: 1150000,
        averageMonthlyExpenses: 175000,
      },
      forecastMetrics: {
        expectedInflows30d: 250000,
        weightedQuotesPipeline: 300000,
        totalPendingQuotesAmount: 850000,
        projectedNetCash30d: 1525000,
        collectionRate: 85,
        quoteConversionRate: 50,
      },
      stockMetrics: {
        trackedCount: 5,
        lowStockCount: 1,
        outOfStockCount: 0,
        totalStockValue: 400000,
        lowStockItems: [],
      },
      quotesPipelineAmount: { count: 3, ttc: 850000, ht: 720000 },
      pendingQuotesAmount: 850000,
    };

    let resolveFetch!: (val: { success: true; data: any }) => void;
    const pendingFetch = new Promise<{ success: true; data: any }>((resolve) => {
      resolveFetch = resolve;
    });

    vi.mocked(getDashboardMetrics).mockImplementationOnce(() => pendingFetch);
    vi.mocked(getDashboardMetrics).mockResolvedValue({ success: true, data: loadedMetrics as any });

    const page = () => React.createElement(HeroLightProvider, null, React.createElement(DashboardAdmin, { onNavigate: vi.fn() }));
    const { rerender } = render(page());

    await act(async () => {
      resolveFetch({ success: true, data: loadedMetrics });
      useStore.setState({ isDataLoaded: true });
    });

    rerender(page());

    await waitFor(
      () => {
        expect(screen.getByRole('heading', { level: 1, name: /^Bon(jour|soir)/ })).toBeInTheDocument();
        expect(screen.getByText(/4 factures soldées/i)).toBeInTheDocument();
        expect(screen.getAllByText('1 500 000').length).toBeGreaterThanOrEqual(1);
        expect(screen.getByText('850 000 FCFA TTC')).toBeInTheDocument();
      },
      { timeout: 3000 }
    );

    // Bascule de période (déclenche re-rendu et mise à jour des modes de paiement)
    fireEvent.click(screen.getByRole('button', { name: 'Période : 30 derniers jours' }));
    fireEvent.click(await screen.findByRole('button', { name: /^13 dernières semaines/ }));
    await waitFor(() => {
      expect(getDashboardMetrics).toHaveBeenCalledWith('quarter');
    });

    const hookErrors = consoleErrorSpy.mock.calls
      .flat()
      .map(String)
      .filter((msg) => /Rendered (more|fewer) hooks|Rules of Hooks/i.test(msg));
    expect(hookErrors).toHaveLength(0);
  });

  it('permet de rendre <AnimatedNumber /> dynamiquement dans des listes de taille variable (.map)', () => {
    const DynamicList = ({ items }: { items: number[] }) =>
      React.createElement(
        'div',
        null,
        items.map((val, idx) =>
          React.createElement(
            'span',
            { key: idx, 'data-testid': `item-${idx}` },
            React.createElement(AnimatedNumber, { value: val, formatter: (n) => `${n} FCFA` })
          )
        )
      );

    const { rerender } = render(React.createElement(DynamicList, { items: [100] }));
    expect(screen.getByTestId('item-0')).toHaveTextContent('100 FCFA');

    rerender(React.createElement(DynamicList, { items: [100, 250, 500] }));
    expect(screen.getByTestId('item-2')).toHaveTextContent('500 FCFA');

    rerender(React.createElement(DynamicList, { items: [] }));
    expect(screen.queryByTestId('item-0')).not.toBeInTheDocument();
  });
});
