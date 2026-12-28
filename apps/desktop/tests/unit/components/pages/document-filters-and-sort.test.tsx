import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { vi, describe, it, expect, beforeEach, afterEach } from 'vitest';
import '@testing-library/jest-dom';
import { InvoicesPage } from '@/components/pages/invoices';
import { QuotesPage } from '@/components/pages/quotes';
import { CreditNotesPage } from '@/components/pages/credit-notes';
import { useStore } from '@/lib/store';

Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

vi.mock('@workspace/ui/components/select', () => {
  const SelectContext = React.createContext<{
    value?: string;
    onValueChange?: (v: string) => void;
  }>({});

  const collectItems = (children: React.ReactNode): Array<{ value: string; label: string }> => {
    const items: Array<{ value: string; label: string }> = [];
    React.Children.forEach(children, (child) => {
      if (!React.isValidElement(child)) return;
      const props = child.props as { value?: string; children?: React.ReactNode };
      if (typeof props.value === 'string') {
        items.push({
          value: props.value,
          label: typeof props.children === 'string' ? props.children : String(props.children ?? props.value),
        });
      } else if (props.children) {
        items.push(...collectItems(props.children));
      }
    });
    return items;
  };

  return {
    Select: ({ children, value, onValueChange }: any) => {
      const items = collectItems(children);
      return (
        <SelectContext.Provider value={{ value, onValueChange }}>
          <div data-testid="select-wrapper">
            <select
              aria-label={
                items.some((i) => i.value === '2026')
                  ? 'Sélecteur année'
                  : items.some((i) => i.value === 'recent')
                  ? 'Sélecteur tri'
                  : 'Sélecteur statut'
              }
              value={value}
              onChange={(e) => onValueChange && onValueChange(e.target.value)}
            >
              {items.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
            {children}
          </div>
        </SelectContext.Provider>
      );
    },
    SelectTrigger: ({ children }: any) => <div>{children}</div>,
    SelectValue: ({ placeholder }: any) => <span>{placeholder}</span>,
    SelectContent: ({ children }: any) => <>{children}</>,
    SelectItem: () => null,
  };
});

vi.mock('@/lib/store', () => ({
  useStore: vi.fn(),
}));

vi.mock('sonner', () => ({
  toast: { success: vi.fn(), error: vi.fn() },
}));

vi.mock('@/app/actions/invoice.actions', () => ({
  getInvoices: vi.fn().mockResolvedValue({ success: true, data: [] }),
  deleteInvoice: vi.fn(),
}));

vi.mock('@/app/actions/quote.actions', () => ({
  getQuotes: vi.fn().mockResolvedValue({ success: true, data: [] }),
  deleteQuote: vi.fn(),
  convertQuoteToInvoice: vi.fn(),
}));

vi.mock('@/app/actions/credit-note.actions', () => ({
  getCreditNotes: vi.fn().mockResolvedValue({ success: true, data: [] }),
  refundCreditNoteAction: vi.fn(),
}));

vi.mock('@/app/actions/payment.actions', () => ({
  createPayment: vi.fn(),
  getPayments: vi.fn().mockResolvedValue({ success: true, data: [] }),
}));

vi.mock('@/components/features/common/PageHeader', () => ({
  PageHeader: ({ title }: any) => <h1>{title}</h1>,
}));

vi.mock('@workspace/ui/components/search-bar', () => ({
  SearchBar: ({ value, onChange, placeholder }: any) => (
    <input
      data-testid="search-bar"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
    />
  ),
}));

// ADR-0106 : le nombre de documents est affiché une seule fois, en pied de liste (« 2 factures · Page 1 sur 1 »).
vi.mock('@workspace/ui/components/pagination-custom', () => ({
  Pagination: ({ totalItems, itemLabel }: any) => (
    <div data-testid="pagination">{`${totalItems} ${itemLabel[totalItems > 1 ? 1 : 0]}`}</div>
  ),
}));

vi.mock('@/components/pages/invoices/InvoiceViews', () => ({
  InvoiceViews: ({ invoices }: any) => (
    <ul data-testid="invoices-list">
      {invoices.map((inv: any) => (
        <li key={inv.id}>{inv.number}</li>
      ))}
    </ul>
  ),
}));

vi.mock('@/components/pages/quotes/QuoteViews', () => ({
  QuoteViews: ({ quotes }: any) => (
    <ul data-testid="quotes-list">
      {quotes.map((q: any) => (
        <li key={q.id}>{q.number}</li>
      ))}
    </ul>
  ),
}));

vi.mock('@/components/features/credit-notes/CreditNoteViews', () => ({
  CreditNoteViews: ({ creditNotes }: any) => (
    <ul data-testid="credit-notes-list">
      {creditNotes.map((cn: any) => (
        <li key={cn.id}>{cn.number}</li>
      ))}
    </ul>
  ),
  getEffectiveCreditNoteCategory: () => 'open',
}));

vi.mock('@/components/fullscreen-document-viewer', () => ({ FullScreenDocumentViewer: () => null }));
vi.mock('@/components/features/export/DataExportModal', () => ({ DataExportModal: () => null }));
vi.mock('@/components/features/common/CreationSuccessModal', () => ({ CreationSuccessModal: () => null }));
vi.mock('@/components/features/credit-notes/CreateCreditNoteModal', () => ({ CreateCreditNoteModal: () => null }));
vi.mock('@/components/features/credit-notes/CreditNoteDetailsDialog', () => ({ CreditNoteDetailsDialog: () => null }));
vi.mock('@/components/pages/invoices/InvoiceDetailsDialog', () => ({ InvoiceDetailsDialog: () => null }));
vi.mock('@/components/pages/invoices/PaymentDialog', () => ({ PaymentDialog: () => null }));
vi.mock('@/components/pages/invoices/InvoiceDeleteDialog', () => ({ InvoiceDeleteDialog: () => null }));
vi.mock('@/components/pages/invoices/InvoiceCancelDialog', () => ({ InvoiceCancelDialog: () => null }));
vi.mock('@/components/pages/quotes/QuoteDetailsDialog', () => ({ QuoteDetailsDialog: () => null }));
vi.mock('@/components/pages/quotes/QuoteDeleteDialog', () => ({ QuoteDeleteDialog: () => null }));

describe('Harmonisaton des filtres Année (2023–2026) et Tri (Factures, Devis, Avoirs)', () => {
  beforeEach(() => {
    vi.mocked(useStore).mockImplementation((selector: any) => {
      const state = {
        invoices: [
          {
            id: 'inv-2026',
            number: 'FAC-001/GM/2026',
            clientId: 'c1',
            clientName: 'Alpha Gabon',
            date: '2026-05-10',
            dueDate: '2026-06-10',
            status: 'UNPAID',
            subtotal: 100000,
            total: 100000,
            items: [],
          },
          {
            id: 'inv-2025',
            number: 'FAC-002/GM/2025',
            clientId: 'c2',
            clientName: 'Beta Services',
            date: '2025-03-15',
            dueDate: '2025-04-15',
            status: 'PAID',
            subtotal: 900000,
            total: 900000,
            items: [],
          },
        ],
        quotes: [
          {
            id: 'q-2026',
            number: 'DEV-001/GM/2026',
            clientId: 'c1',
            clientName: 'Alpha Gabon',
            date: '2026-06-01',
            validUntil: '2026-07-01',
            status: 'EN_ATTENTE',
            subtotal: 150000,
            total: 150000,
            items: [],
          },
          {
            id: 'q-2024',
            number: 'DEV-002/GM/2024',
            clientId: 'c2',
            clientName: 'Beta Services',
            date: '2024-09-12',
            validUntil: '2024-10-12',
            status: 'CONVERTI',
            subtotal: 750000,
            total: 750000,
            items: [],
          },
        ],
        creditNotes: [
          {
            id: 'cn-2026',
            number: 'AVR-001/GM/2026',
            invoiceId: 'inv-2026',
            clientId: 'c1',
            clientName: 'Alpha Gabon',
            date: '2026-05-20',
            total: 50000,
            items: [],
            status: 'open',
          },
          {
            id: 'cn-2023',
            number: 'AVR-002/GM/2023',
            invoiceId: 'inv-2025',
            clientId: 'c2',
            clientName: 'Beta Services',
            date: '2023-11-05',
            total: 400000,
            items: [],
            status: 'open',
          },
        ],
        payments: [],
        setInvoices: vi.fn(),
        setQuotes: vi.fn(),
        setPayments: vi.fn(),
        setCreditNotes: vi.fn(),
        settings: {},
        user: { role: 'admin', id: 'admin-1', name: 'Admin' },
        viewFormat: { invoices: 'table', quotes: 'table', creditNotes: 'table' },
        isDataLoaded: true,
      };
      return selector(state);
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('Factures : affiche Année 2026..2023 (sans Exercice), trie par montant décroissant et filtre par année', () => {
    render(<InvoicesPage onCreateInvoice={vi.fn()} onEditInvoice={vi.fn()} />);

    expect(screen.queryByText(/Exercice 202/i)).not.toBeInTheDocument();
    expect(screen.getByText('Année 2026')).toBeInTheDocument();
    expect(screen.getByText('2 factures')).toBeInTheDocument();

    const listBefore = Array.from(screen.getByTestId('invoices-list').querySelectorAll('li')).map((li) => li.textContent);
    expect(listBefore).toEqual(['FAC-001/GM/2026', 'FAC-002/GM/2025']);

    fireEvent.change(screen.getByLabelText('Sélecteur tri'), { target: { value: 'amount_desc' } });
    const listSorted = Array.from(screen.getByTestId('invoices-list').querySelectorAll('li')).map((li) => li.textContent);
    expect(listSorted).toEqual(['FAC-002/GM/2025', 'FAC-001/GM/2026']);

    fireEvent.change(screen.getByLabelText('Sélecteur année'), { target: { value: '2025' } });
    expect(screen.getByText('1 facture')).toBeInTheDocument();
    expect(screen.queryByText('FAC-001/GM/2026')).not.toBeInTheDocument();
    expect(screen.getByText('FAC-002/GM/2025')).toBeInTheDocument();
  });

  it('Devis : affiche Année 2026..2023 (sans Exercice), trie par montant décroissant et filtre par année', () => {
    render(<QuotesPage onCreateQuote={vi.fn()} />);

    expect(screen.queryByText(/Exercice 202/i)).not.toBeInTheDocument();
    expect(screen.getByText('Année 2026')).toBeInTheDocument();
    expect(screen.getByText('2 devis')).toBeInTheDocument();

    const listBefore = Array.from(screen.getByTestId('quotes-list').querySelectorAll('li')).map((li) => li.textContent);
    expect(listBefore).toEqual(['DEV-001/GM/2026', 'DEV-002/GM/2024']);

    fireEvent.change(screen.getByLabelText('Sélecteur tri'), { target: { value: 'amount_desc' } });
    const listSorted = Array.from(screen.getByTestId('quotes-list').querySelectorAll('li')).map((li) => li.textContent);
    expect(listSorted).toEqual(['DEV-002/GM/2024', 'DEV-001/GM/2026']);

    fireEvent.change(screen.getByLabelText('Sélecteur année'), { target: { value: '2024' } });
    expect(screen.getByText('1 devis')).toBeInTheDocument();
    expect(screen.queryByText('DEV-001/GM/2026')).not.toBeInTheDocument();
    expect(screen.getByText('DEV-002/GM/2024')).toBeInTheDocument();
  });

  it('Avoirs : affiche Année 2026..2023 (sans Exercice), trie et filtre par année', () => {
    render(<CreditNotesPage />);

    expect(screen.queryByText(/Exercice 202/i)).not.toBeInTheDocument();
    expect(screen.getByText('Année 2026')).toBeInTheDocument();
    expect(screen.getByText('2 avoirs')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Sélecteur tri'), { target: { value: 'amount_desc' } });
    const listSorted = Array.from(screen.getByTestId('credit-notes-list').querySelectorAll('li')).map((li) => li.textContent);
    expect(listSorted).toEqual(['AVR-002/GM/2023', 'AVR-001/GM/2026']);

    fireEvent.change(screen.getByLabelText('Sélecteur année'), { target: { value: '2023' } });
    expect(screen.getByText('1 avoir')).toBeInTheDocument();
    expect(screen.queryByText('AVR-001/GM/2026')).not.toBeInTheDocument();
    expect(screen.getByText('AVR-002/GM/2023')).toBeInTheDocument();
  });
});

