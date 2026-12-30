import '@testing-library/jest-dom';
import * as React from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Aperçu A4 et fenêtre d'envoi (ADR-0106, complément du 29/12). */
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() } }));
vi.mock('@/components/document-a4', () => ({ DocumentA4: () => <div>Document A4</div> }));
vi.mock('@/lib/electron-print', () => ({
  printElement: vi.fn(), buildPrintHtml: vi.fn(),
  exportElementToPdfBase64: vi.fn().mockResolvedValue({ pdfBase64: 'JVBERi0xLjQ=' }), exportElementToPdfDialog: vi.fn(),
}));
vi.mock('@/app/actions/client.actions', () => ({ updateClient: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock('@/app/actions/settings.actions', () => ({ updateSettings: vi.fn(), clearSmtpPasswordAction: vi.fn() }));
vi.mock('@/app/actions/share.actions', () => ({
  logDocumentShareAction: vi.fn().mockResolvedValue({ success: true }), sendDocumentEmailInAppAction: vi.fn(), testSmtpConnectionAction: vi.fn(),
}));

import { FullScreenDocumentViewer } from '@/components/fullscreen-document-viewer';
import { ShareDocumentModal } from '@/components/features/share/ShareDocumentModal';

const invoice = {
  id: 'inv-1', number: 'FAC-001/TST/2026', clientId: 'cli-1', clientName: 'Client fictif', date: '2026-12-29', dueDate: '2027-01-28',
  status: 'UNPAID', subtotal: 100_000, discount: 0, taxBase: 100_000, cssAmount: 0, tpsAmount: 0, tvaAmount: 0, total: 100_000, items: [], payments: [],
} as never;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal('open', vi.fn());
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Aperçu A4 plein écran', () => {
  it('« Envoyer au client » s’ouvre devant l’aperçu, et Échap ne ferme que cette fenêtre', async () => {
    const onClose = vi.fn();
    render(<FullScreenDocumentViewer type="facture" data={invoice} title="Facture FAC-001" onClose={onClose} />);
    const viewer = screen.getByRole('dialog', { name: 'Facture FAC-001' });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer au client' }));
    const share = await screen.findByRole('dialog', { name: 'Envoyer la facture' });

    // Même niveau, tous deux sur <body> : c'est l'ordre d'ouverture qui décide, la fenêtre d'envoi est après l'aperçu.
    expect(viewer.parentElement).toBe(document.body);
    expect(viewer).toHaveClass('z-50');
    expect(share).toHaveClass('z-50');
    expect(viewer.compareDocumentPosition(share) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    fireEvent.keyDown(share, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Envoyer la facture' })).toBeNull());
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each([['une page', 1118], ['deux pages', 2236]])('%s : la place réservée est celle de la feuille réduite, aucun vide ne défile', (_pages, sheetHeight) => {
    // Zone de lecture de 816 px de haut : une page y tient à 68 %.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(1440);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(816);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(sheetHeight);
    render(<FullScreenDocumentViewer type="facture" data={invoice} onClose={vi.fn()} />);
    const place = screen.getByRole('region', { name: 'Feuille' }).firstElementChild as HTMLElement;
    const fit = (816 - 56) / 1118;
    expect(parseFloat(place.style.height)).toBeCloseTo(sheetHeight * fit, 1);
    fireEvent.click(screen.getByRole('button', { name: "Agrandir l'aperçu" }));
    expect(parseFloat(place.style.height)).toBeCloseTo(sheetHeight * fit * 1.25, 1);
  });
});

describe('Envoi par WhatsApp', () => {
  it('un numéro refusé retire la confirmation de l’envoi précédent', async () => {
    render(<ShareDocumentModal open onOpenChange={vi.fn()} document={invoice} type="invoice" />);
    const phone = screen.getByLabelText(/Numéro WhatsApp/);
    fireEvent.change(phone, { target: { value: '077 12 34 56' } });
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir WhatsApp/ }));
    expect(await screen.findByText('WhatsApp est ouvert')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole('button', { name: /WhatsApp$/ })).toBeEnabled());
    fireEvent.change(phone, { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: /WhatsApp$/ }));
    expect(await screen.findByText(/Saisissez un numéro WhatsApp valide/)).toBeInTheDocument();
    expect(screen.queryByText('WhatsApp est ouvert')).toBeNull();
  });
});
