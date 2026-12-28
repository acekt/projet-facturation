import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import React from 'react';
import { render, screen, cleanup, waitFor, fireEvent, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { useStore } from '@/lib/store';
import { QuoteEditor } from '@/components/pages/quote-editor';
import { InvoiceEditor } from '@/components/pages/invoice-editor';
import { ClientsPage } from '@/components/pages/clients';
import { ServicesPage } from '@/components/pages/services';
import { ServiceFormDialog } from '@/components/pages/services/ServiceFormDialog';
import { UserEditor } from '@/components/pages/user-editor';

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

global.ResizeObserver = class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

vi.mock('sonner', () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
  },
}));

const getQuoteByIdMock = vi.fn();
const updateQuoteMock = vi.fn();
vi.mock('@/app/actions/quote.actions', () => ({
  getQuotes: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getQuoteById: (...args: any[]) => getQuoteByIdMock(...args),
  createQuote: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateQuote: (...args: any[]) => updateQuoteMock(...args),
}));

const getInvoiceByIdMock = vi.fn();
const updateInvoiceMock = vi.fn();
vi.mock('@/app/actions/invoice.actions', () => ({
  getInvoices: vi.fn().mockResolvedValue({ success: true, data: [] }),
  getInvoiceById: (...args: any[]) => getInvoiceByIdMock(...args),
  createInvoice: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateInvoice: (...args: any[]) => updateInvoiceMock(...args),
  getProvisionalInvoiceNumber: vi.fn().mockResolvedValue({ success: true, data: 'FAC-2026-0001' }),
}));

const getUsersMock = vi.fn();
vi.mock('@/app/actions/user.actions', () => ({
  getUsers: (...args: any[]) => getUsersMock(...args),
  createUser: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateUser: vi.fn().mockResolvedValue({ success: true, data: {} }),
  deleteUser: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/app/actions/client.actions', () => ({
  getClients: vi.fn().mockResolvedValue({ success: true, data: [] }),
  createClient: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateClientAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
  deleteClient: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/app/actions/service.actions', () => ({
  getServices: vi.fn().mockResolvedValue({ success: true, data: [] }),
  createService: vi.fn().mockResolvedValue({ success: true, data: {} }),
  updateServiceAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
  deleteService: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/app/actions/custom-options.actions', () => ({
  getCustomSelectOptionsAction: vi.fn().mockResolvedValue({ success: true, data: { added: [], hiddenValues: [] } }),
  addCustomSelectOptionAction: vi.fn().mockResolvedValue({ success: true, data: {} }),
  removeCustomSelectOptionAction: vi.fn().mockResolvedValue({ success: true }),
}));

describe('Pré-remplissage immédiat et conservation en mode édition (Documents, Clients, Services, Utilisateurs)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useStore.setState({
      user: { id: 'admin-1', username: 'admin', name: 'Admin', email: 'admin@test.ga', role: 'admin' } as any,
      isDataLoaded: true,
      viewFormat: { clients: 'table', services: 'table', quotes: 'table', invoices: 'table', creditNotes: 'table' },
      clients: [
        {
          id: 'cli-1',
          name: 'Gabon Telecom SA',
          email: 'facturation@gabontelecom.ga',
          phone: '+241 01 44 55 66',
          address: 'Libreville Centre',
          nif: '12345A',
          rccm: 'RG/LBV/2020/B/99',
          status: 'active',
          createdAt: '2026-01-01',
        },
        {
          id: 'cli-2',
          name: 'SEEG Entreprise',
          email: 'seeg@test.ga',
          phone: '074112233',
          address: 'Port-Gentil',
          nif: '99887Z',
          rccm: 'RG/POG/2021/B/12',
          status: 'Inactif' as any,
          createdAt: '2026-01-02',
        },
      ],
      services: [
        {
          id: 'srv-1',
          name: 'Déploiement Fibre',
          category: 'Développement & IT',
          description: 'Installation complète',
          unitPrice: 250000,
          trackStock: 1,
          stockItemName: 'Câble Optique 100m',
          stockQuantity: 12,
          minStockAlert: 3,
          unit: 'Lot',
        },
        {
          id: 'srv-2',
          name: 'Maintenance Offerte',
          category: 'Maintenance & Support',
          description: 'Support inclus',
          unitPrice: 0,
          trackStock: 0,
          stockItemName: '',
          stockQuantity: 0,
          minStockAlert: 5,
          unit: 'Forfait',
        },
      ],
      quotes: [
        {
          id: 'quote-edit-1',
          number: 'DEV-042/GM/2026',
          clientId: 'cli-1',
          clientName: 'Gabon Telecom SA',
          clientEmail: 'facturation@gabontelecom.ga',
          date: '2026-11-01T10:00:00Z',
          validUntil: '2026-12-01',
          subject: 'Contrat Fibre Optique',
          subtotal: 500000,
          discount: 25000,
          taxBase: 479750,
          cssAmount: 4750,
          tpsAmount: 0,
          tvaAmount: 86355,
          total: 566105,
          notes: 'Validité 30 jours ferme',
          status: 'EN_ATTENTE',
          createdAt: '2026-11-01',
          items: [
            {
              id: 'qi-1',
              quoteId: 'quote-edit-1',
              serviceId: 'srv-1',
              description: 'Déploiement Fibre',
              quantity: 2,
              unitPrice: 250000,
              total: 500000,
            },
          ],
        },
      ],
      invoices: [
        {
          id: 'inv-draft-1',
          number: 'FAC-077/GM/2026',
          clientId: 'cli-1',
          clientName: 'Gabon Telecom SA',
          clientEmail: 'facturation@gabontelecom.ga',
          date: '2026-11-03',
          dueDate: '2026-12-03',
          subject: 'Facturation Fibre Phase 1',
          subtotal: 250000,
          discount: 10000,
          taxBase: 242400,
          cssAmount: 2400,
          tpsAmount: 0,
          tvaAmount: 43632,
          total: 286032,
          notes: 'Paiement par virement uniquement',
          status: 'draft',
          payments: [],
          createdAt: '2026-11-03',
          items: [
            {
              id: 'ii-1',
              invoiceId: 'inv-draft-1',
              serviceId: 'srv-1',
              description: 'Déploiement Fibre',
              quantity: 1,
              unitPrice: 250000,
              total: 250000,
            },
          ],
        },
      ],
      users: [
        {
          id: 'usr-1',
          username: 'op@test.ga',
          name: 'Jean Opérateur',
          email: 'op@test.ga',
          phone: '077889900',
          role: 'user',
          is_active: 1,
          force_password_change: 0,
          created_at: '2026-01-01',
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('QuoteEditor pré-remplit immédiatement un devis et ne perd pas les modifications lors d’un re-render parent', async () => {
    getQuoteByIdMock.mockResolvedValue({
      success: true,
      data: useStore.getState().quotes[0],
    });

    const { rerender } = render(<QuoteEditor onBack={() => {}} editingId="quote-edit-1" />);

    expect(screen.getByText('DEV-042/GM/2026', { exact: false })).toBeInTheDocument();
    expect(screen.getByDisplayValue('Contrat Fibre Optique')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Validité 30 jours ferme')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sélectionner une prestation' })).toHaveTextContent('Déploiement Fibre');
    expect(screen.getByDisplayValue('250 000')).toBeInTheDocument();

    const subjectInput = screen.getByDisplayValue('Contrat Fibre Optique') as HTMLInputElement;
    fireEvent.change(subjectInput, { target: { value: 'Contrat Fibre Modifié par Utilisateur' } });
    expect(subjectInput.value).toBe('Contrat Fibre Modifié par Utilisateur');

    // Simule un re-render du parent ProtectedAppShell passant une nouvelle fonction fléchée onBack
    rerender(<QuoteEditor onBack={() => {}} editingId="quote-edit-1" />);

    await waitFor(() => {
      expect(getQuoteByIdMock).toHaveBeenCalledTimes(1);
    });
    expect((screen.getByDisplayValue('Contrat Fibre Modifié par Utilisateur') as HTMLInputElement).value).toBe(
      'Contrat Fibre Modifié par Utilisateur'
    );
  });

  it('InvoiceEditor pré-remplit un brouillon de facture, conserve les saisies sur re-render et appelle updateInvoice', async () => {
    getInvoiceByIdMock.mockResolvedValue({
      success: true,
      data: useStore.getState().invoices[0],
    });
    updateInvoiceMock.mockResolvedValue({
      success: true,
      data: useStore.getState().invoices[0],
    });

    const { rerender } = render(<InvoiceEditor onBack={() => {}} editingId="inv-draft-1" />);

    expect(screen.getByText('Modifier le brouillon de facture')).toBeInTheDocument();
    expect(screen.getByText('N° FAC-077/GM/2026')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Facturation Fibre Phase 1')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Paiement par virement uniquement')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Sélectionner une prestation' })).toHaveTextContent('Déploiement Fibre');

    const subjectInput = screen.getByDisplayValue('Facturation Fibre Phase 1') as HTMLInputElement;
    fireEvent.change(subjectInput, { target: { value: 'Facturation Fibre Corrigée' } });

    rerender(<InvoiceEditor onBack={() => {}} editingId="inv-draft-1" />);

    await waitFor(() => {
      expect(getInvoiceByIdMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByDisplayValue('Facturation Fibre Corrigée')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Enregistrer le brouillon'));
    await waitFor(() => {
      expect(updateInvoiceMock).toHaveBeenCalledWith(
        'inv-draft-1',
        expect.objectContaining({
          subject: 'Facturation Fibre Corrigée',
          status: 'draft',
        })
      );
    });
  });

  it('ClientsPage pré-remplit toutes les informations du client sélectionné à l’ouverture du formulaire Modifier', async () => {
    render(<ClientsPage />);

    const triggers = screen.getAllByRole('button').filter((btn) => btn.textContent?.includes('Actions') || btn.getAttribute('aria-haspopup') === 'menu');
    // Ouvre le menu d'action du premier client puis clique sur Modifier
    const moreButtons = document.querySelectorAll('table tbody tr button');
    expect(moreButtons.length).toBeGreaterThan(0);
    fireEvent.pointerDown(moreButtons[0]);
    fireEvent.click(moreButtons[0]);

    const editMenuItem = await screen.findByText('Modifier');
    fireEvent.click(editMenuItem);

    expect(await screen.findByDisplayValue('Gabon Telecom SA')).toBeInTheDocument();
    expect(screen.getByDisplayValue('facturation@gabontelecom.ga')).toBeInTheDocument();
    expect(screen.getByDisplayValue('+241 01 44 55 66')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Libreville Centre')).toBeInTheDocument();
    expect(screen.getByDisplayValue('12345A')).toBeInTheDocument();
    expect(screen.getByDisplayValue('RG/LBV/2020/B/99')).toBeInTheDocument();
  });

  it('ServicesPage pré-remplit toutes les informations du service (y compris prix 0 et champs stock) lors de la modification', async () => {
    render(<ServicesPage />);

    const moreButtons = document.querySelectorAll('table tbody tr button');
    expect(moreButtons.length).toBe(2);
    fireEvent.pointerDown(moreButtons[0]);
    fireEvent.click(moreButtons[0]);

    const editFirst = await screen.findByText('Modifier');
    fireEvent.click(editFirst);

    const firstDialog = await screen.findByRole('dialog');
    expect(within(firstDialog).getByDisplayValue('Déploiement Fibre')).toBeInTheDocument();
    expect(within(firstDialog).getByDisplayValue('250 000')).toBeInTheDocument();
    expect(within(firstDialog).getByDisplayValue('Installation complète')).toBeInTheDocument();
    expect(within(firstDialog).getByDisplayValue('Câble Optique 100m')).toBeInTheDocument();
    expect(within(firstDialog).getByDisplayValue('12')).toBeInTheDocument();
    expect(within(firstDialog).getByText('Développement & IT')).toBeInTheDocument();
    expect(within(firstDialog).getByText('Lot')).toBeInTheDocument();

    // Ferme et ouvre le deuxième service (prix 0, autre catégorie/unité) pour vérifier qu'il n'y a aucun résidu
    fireEvent.keyDown(firstDialog, { key: 'Escape', code: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    const refreshedButtons = document.querySelectorAll('table tbody tr button');
    fireEvent.pointerDown(refreshedButtons[1]);
    fireEvent.click(refreshedButtons[1]);
    const editSecond = await screen.findByText('Modifier');
    fireEvent.click(editSecond);

    const secondDialog = await screen.findByRole('dialog');
    expect(within(secondDialog).getByDisplayValue('Maintenance Offerte')).toBeInTheDocument();
    expect(within(secondDialog).getByDisplayValue('0')).toBeInTheDocument();
    expect(within(secondDialog).getByDisplayValue('Support inclus')).toBeInTheDocument();
    expect(within(secondDialog).getByText('Maintenance & Support')).toBeInTheDocument();
  });

  it('UserEditor pré-remplit immédiatement les données utilisateur et conserve la saisie lors d’un re-render parent', async () => {
    getUsersMock.mockResolvedValue({
      success: true,
      data: useStore.getState().users,
    });

    const { rerender } = render(<UserEditor onBack={() => {}} editingId="usr-1" />);

    expect(screen.getByDisplayValue('Jean Opérateur')).toBeInTheDocument();
    expect(screen.getByDisplayValue('op@test.ga')).toBeInTheDocument();
    expect(screen.getByDisplayValue('077889900')).toBeInTheDocument();

    const nameInput = screen.getByDisplayValue('Jean Opérateur') as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: 'Jean Opérateur Modifié' } });

    rerender(<UserEditor onBack={() => {}} editingId="usr-1" />);

    await waitFor(() => {
      expect(getUsersMock).toHaveBeenCalledTimes(1);
    });
    expect(screen.getByDisplayValue('Jean Opérateur Modifié')).toBeInTheDocument();
  });

  it('ServiceFormDialog bloque le scroll horizontal et affiche la liste des unités hors de la fenêtre défilante (jamais coupée)', () => {
    render(
      <ServiceFormDialog
        isOpen={true}
        onOpenChange={vi.fn()}
        isEdit={false}
        formData={{
          name: '',
          description: '',
          category: 'Prestation de services',
          unitPrice: 0,
          trackStock: 1,
          stockItemName: '',
          stockQuantity: 0,
          minStockAlert: 5,
          unit: 'Unité',
        }}
        onChange={vi.fn()}
        onSubmit={vi.fn()}
        isSubmitting={false}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog.className).toContain('overflow-x-hidden');

    const unitTrigger = dialog.querySelector('#stock-unit') as HTMLButtonElement;
    expect(unitTrigger).toBeTruthy();
    fireEvent.click(unitTrigger);

    const addUnitInput = screen.getByPlaceholderText('Nouvelle unité...');
    // Avant : une liste `absolute` à l'intérieur de la fenêtre, coupée par son défilement (ADR-0106).
    expect(dialog.contains(addUnitInput)).toBe(false);
    expect(addUnitInput.closest('[data-radix-popper-content-wrapper]')).toBeTruthy();
  });
});
