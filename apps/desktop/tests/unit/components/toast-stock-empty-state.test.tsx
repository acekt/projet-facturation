import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { render, screen, waitFor, fireEvent, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';

const { capturedToasterProps, mockGetStockMovements } = vi.hoisted(() => ({
  capturedToasterProps: [] as Array<Record<string, any>>,
  mockGetStockMovements: vi.fn(),
}));

vi.mock('sonner', () => ({
  Toaster: (props: Record<string, any>) => {
    capturedToasterProps.push(props);
    return <div data-testid="sonner-toaster" data-position={props.position} data-offset={props.offset} />;
  },
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock('@/components/cloud-sync-runner', () => ({
  CloudSyncRunner: () => null,
}));

vi.mock('@/app/actions/stock.actions', () => ({
  getStockMovements: mockGetStockMovements,
}));

import { Providers } from '@/components/providers';
import { Toaster as UiToaster } from '@workspace/ui/components/sonner';
import { StockHistoryDialog } from '@/components/pages/stock/StockHistoryDialog';
import { EmptyState } from '@workspace/ui/components/empty-state';
import { InvoiceViews } from '@/components/pages/invoices/InvoiceViews';
import { QuoteViews } from '@/components/pages/quotes/QuoteViews';
import { CreditNoteViews } from '@/components/features/credit-notes/CreditNoteViews';
import { FileText } from 'lucide-react';

describe('UI Fixes — Toasts en bas, Modale Historique Stock & États Vides', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    capturedToasterProps.length = 0;

    // Polyfill scrollTo in jsdom for InvoiceViews / QuoteViews
    Element.prototype.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
  });

  it('1. Positionne toutes les alertes Toast en bas à droite (position="bottom-right", offset={20})', () => {
    render(
      <Providers>
        <div>App Content</div>
      </Providers>
    );

    const providerToaster = capturedToasterProps[0];
    expect(providerToaster).toBeDefined();
    expect(providerToaster.position).toBe('bottom-right');
    expect(providerToaster.offset).toBe(20);
    expect(providerToaster.closeButton).toBe(true);
    expect(providerToaster.icons?.success).toBeDefined();

    render(<UiToaster />);
    const uiToaster = capturedToasterProps[1];
    expect(uiToaster.position).toBe('bottom-right');
    expect(uiToaster.offset).toBe(20);
  });

  it('2. StockHistoryDialog utilise sm:max-w-[940px] w-[95vw], 7 colonnes calibrées et 6 lignes par page', async () => {
    const sampleMovements = Array.from({ length: 8 }, (_, idx) => ({
      id: `mov-${idx + 1}`,
      type: idx % 2 === 0 ? 'INVOICE_DEDUCTION' : 'INVENTORY_IN',
      quantity: idx + 1,
      previousStock: 20,
      newStock: idx % 2 === 0 ? 20 - (idx + 1) : 20 + (idx + 1),
      referenceDoc: `FAC-0${60 + idx}/GM/2026`,
      notes: `Mouvement test détaillé numéro ${idx + 1} sans troncature ni collision scrollbar`,
      createdAt: `2026-07-0${idx + 1}T10:00:00.000Z`,
    }));

    mockGetStockMovements.mockResolvedValue({ success: true, data: sampleMovements });

    render(
      <StockHistoryDialog
        isOpen={true}
        onOpenChange={vi.fn()}
        serviceId="srv-detector"
        serviceName="Détecteur optique de fumée"
        stockItemName="Détecteur optique de fumée"
      />
    );

    await waitFor(() => {
      expect(screen.getByText('NOTES / MOTIF')).toBeInTheDocument();
    });

    const dialogContent = document.body.querySelector('[data-slot="dialog-content"]');
    expect(dialogContent).not.toBeNull();
    expect(dialogContent?.className).toContain('sm:max-w-[940px]');
    expect(dialogContent?.className).toContain('w-[95vw]');

    // Vérifier les 8 intitulés exacts (dont PAR : auteur du mouvement, ADR-0090 amendement 1) et la colonne NOTES / MOTIF avec pr-4
    for (const headerText of ['DATE & HEURE', 'TYPE', 'QTÉ', 'AVANT', 'APRÈS', 'RÉF. DOCUMENT', 'PAR', 'NOTES / MOTIF']) {
      expect(screen.getByText(headerText)).toBeInTheDocument();
    }
    const notesHeader = screen.getByText('NOTES / MOTIF').closest('th');
    expect(notesHeader?.className).toContain('min-w-[200px]');
    expect(notesHeader?.className).toContain('pr-4');

    // Pagination calibrée à 6 lignes par page : 8 éléments => Page 1 sur 2 (6 lignes de données)
    expect(screen.getByText('Page 1 sur 2')).toBeInTheDocument();
    const tbodyRowsPage1 = document.body.querySelectorAll('[data-slot="table-body"] tr');
    expect(tbodyRowsPage1.length).toBe(6);

    // Passage à la page 2 : affiche les 2 mouvements restants
    const buttons = Array.from(document.body.querySelectorAll('button'));
    const nextButton = buttons.find((btn) => btn.querySelector('.lucide-chevron-right'));
    expect(nextButton).toBeDefined();
    fireEvent.click(nextButton!);

    await waitFor(() => {
      expect(screen.getByText('Page 2 sur 2')).toBeInTheDocument();
    });
    const tbodyRowsPage2 = document.body.querySelectorAll('[data-slot="table-body"] tr');
    expect(tbodyRowsPage2.length).toBe(2);
  });

  it('3. États vides sans double carte border-dashed ni uppercase forcé sur Factures, Devis et Avoirs', () => {
    const dummyUser = { id: 'u1', name: 'Admin', role: 'admin' as const };

    // A. EmptyState direct
    const { container: emptyContainer } = render(
      <EmptyState
        icon={FileText}
        title="Aucune facture trouvée"
        description="Aucune facture enregistrée dans cette vue."
      />
    );
    const emptyBox = emptyContainer.firstElementChild as HTMLElement;
    expect(emptyBox.className).not.toContain('border-dashed');
    expect(emptyBox.className).not.toContain('shadow-sm');
    const emptyTitle = screen.getByText('Aucune facture trouvée');
    expect(emptyTitle.className).toContain('text-base');
    expect(emptyTitle.className).toContain('font-semibold');
    expect(emptyTitle.className).not.toContain('uppercase');
    const emptyDesc = screen.getByText('Aucune facture enregistrée dans cette vue.');
    expect(emptyDesc.className).toContain('text-sm');
    expect(emptyDesc.className).toContain('font-normal');
    expect(emptyDesc.className).toContain('text-slate-500');
    expect(emptyDesc.className).not.toContain('uppercase');
    cleanup();

    // B. InvoiceViews vide
    render(
      <InvoiceViews
        invoices={[]}
        viewFormat="table"
        user={dummyUser}
        searchQuery=""
        isDownloading={null}
        onViewDetails={vi.fn()}
        onPreview={vi.fn()}
        onDownloadPDF={vi.fn()}
        onEdit={vi.fn()}
        onRecordPayment={vi.fn()}
        onCancel={vi.fn()}
        onDelete={vi.fn()}
        onCreateInvoice={vi.fn()}
      />
    );
    expect(screen.getByText('Aucune facture trouvée')).toBeInTheDocument();
    cleanup();

    // C. QuoteViews vide
    render(
      <QuoteViews
        quotes={[]}
        viewFormat="table"
        user={dummyUser}
        searchQuery=""
        isDownloading={null}
        onViewDetails={vi.fn()}
        onPreview={vi.fn()}
        onDownloadPDF={vi.fn()}
        onEdit={vi.fn()}
        onConvertToInvoice={vi.fn()}
        onDelete={vi.fn()}
        onCreateQuote={vi.fn()}
      />
    );
    expect(screen.getByText('Aucun devis trouvé')).toBeInTheDocument();
    cleanup();

    // D. CreditNoteViews vide (table + horizontal + grid)
    for (const fmt of ['table', 'horizontal', 'block'] as const) {
      const { container } = render(
        <CreditNoteViews
          creditNotes={[]}
          viewFormat={fmt}
          isDownloading={null}
          getInvoiceStatusInfo={() => null}
          onViewDetails={vi.fn()}
          onPreview={vi.fn()}
          onDownloadPDF={vi.fn()}
        />
      );
      const cnTitle = screen.getByText('Aucun avoir trouvé');
      expect(cnTitle.className).not.toContain('uppercase');
      expect(cnTitle.className).toContain('text-base');
      expect(container.querySelector('.border-dashed')).toBeNull();
      cleanup();
    }
  });
});

