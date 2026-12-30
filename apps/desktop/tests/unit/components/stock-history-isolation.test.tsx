/**
 * Historique du stock : la fenêtre n'affiche QUE les mouvements de l'article demandé (demande utilisateur du
 * 2026-11-20). Cas reproduits : réponse tardive d'un autre article (course entre deux chargements), échec
 * de chargement, et mouvement d'un autre article renvoyé par erreur.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';

const { mockGetStockMovements, mockGetRecentStockMovements } = vi.hoisted(() => ({ mockGetStockMovements: vi.fn(), mockGetRecentStockMovements: vi.fn() }));
vi.mock('@/app/actions/stock.actions', () => ({ getStockMovements: mockGetStockMovements, getRecentStockMovements: mockGetRecentStockMovements }));

import { StockHistoryDialog } from '@/components/pages/stock/StockHistoryDialog';

const mvt = (serviceId: string, notes: string) => ({
  id: `${serviceId}-${notes}`,
  serviceId,
  type: 'INVENTORY_IN',
  quantity: 1,
  previousStock: 0,
  newStock: 1,
  referenceDoc: null,
  notes,
  createdByName: 'Opérateur',
  createdAt: '2026-11-10T10:00:00.000Z',
});

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

const dialog = (serviceId: string | null, name: string) => (
  <StockHistoryDialog isOpen onOpenChange={() => {}} serviceId={serviceId} serviceName={name} stockItemName={name} />
);

describe('StockHistoryDialog — historique propre à chaque article', () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(() => cleanup());

  it('une réponse tardive du précédent article n\'est jamais affichée sous le nouvel article', async () => {
    const lentA = deferred<{ success: boolean; data: unknown[] }>();
    mockGetStockMovements.mockImplementation((id: string) =>
      id === 'article-A' ? lentA.promise : Promise.resolve({ success: true, data: [mvt('article-B', 'Mouvement de B')] })
    );

    const { rerender } = render(dialog('article-A', 'Article A'));
    rerender(dialog('article-B', 'Article B'));
    await screen.findByText('Mouvement de B');

    // La réponse de A arrive APRÈS : elle doit être ignorée.
    lentA.resolve({ success: true, data: [mvt('article-A', 'Mouvement de A')] });
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Mouvement de A')).not.toBeInTheDocument();
    expect(screen.getByText('Mouvement de B')).toBeInTheDocument();
  });

  it('un échec de chargement affiche un message et non l\'historique de l\'article précédent', async () => {
    mockGetStockMovements.mockResolvedValueOnce({ success: true, data: [mvt('article-A', 'Mouvement de A')] });
    const { rerender } = render(dialog('article-A', 'Article A'));
    await screen.findByText('Mouvement de A');

    mockGetStockMovements.mockResolvedValueOnce({ success: false, error: 'Unauthorized' });
    rerender(dialog('article-B', 'Article B'));
    await screen.findByRole('alert');
    expect(screen.queryByText('Mouvement de A')).not.toBeInTheDocument();
  });

  it('un mouvement portant un autre article est écarté', async () => {
    mockGetStockMovements.mockResolvedValue({ success: true, data: [mvt('article-A', 'Mouvement de A'), mvt('article-Z', 'Mouvement étranger')] });
    render(dialog('article-A', 'Article A'));
    await screen.findByText('Mouvement de A');
    await waitFor(() => expect(screen.queryByText('Mouvement étranger')).not.toBeInTheDocument());
  });

  it('sans article, montre les derniers mouvements de tous les articles, chacun avec son nom', async () => {
    mockGetRecentStockMovements.mockResolvedValue({
      success: true,
      data: [
        { ...mvt('article-A', 'Livraison'), serviceName: 'Article A', stockItemName: 'Article A' },
        { ...mvt('article-Z', 'Retour chantier'), serviceName: 'Article Z', stockItemName: 'Article Z' },
      ],
    });
    render(dialog(null, ''));
    await screen.findByText('Article A');
    expect(screen.getByText('Article Z')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Article' })).toBeInTheDocument();
    expect(mockGetStockMovements).not.toHaveBeenCalled();
  });
});
