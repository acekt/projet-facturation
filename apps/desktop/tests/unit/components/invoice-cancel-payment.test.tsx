/**
 * Mission 09, lot 4 (C5) : annulation d'un paiement depuis la fiche de la facture (administrateur, motif obligatoire).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import * as React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import '@testing-library/jest-dom';
import { InvoiceDetailsDialog } from '@/components/pages/invoices/InvoiceDetailsDialog';
import type { Invoice } from '@/lib/store';

const invoice = {
  id: 'f1', number: 'FAC-001/TST/2026', clientName: 'Client fictif', date: '2026-11-24', dueDate: '2026-12-24',
  total: 118_000, subtotal: 100_000, status: 'PAID', items: [],
  payments: [{ id: 'p1', amount: 118_000, paymentMethod: 'Espèces', date: '2026-11-24', reference: 'REG-24112026-1234' }],
} as unknown as Invoice;

describe('Fiche de facture — annulation d\'un paiement', () => {
  afterEach(() => cleanup());

  it('n\'est pas proposée sans le droit (pas de gestionnaire fourni)', () => {
    render(<InvoiceDetailsDialog isOpen invoice={invoice} onOpenChange={() => {}} onOpenPreview={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Annuler' })).not.toBeInTheDocument();
  });

  it('exige un motif, puis transmet le paiement et le motif', async () => {
    const onCancelPayment = vi.fn(async () => true);
    render(<InvoiceDetailsDialog isOpen invoice={invoice} onOpenChange={() => {}} onOpenPreview={() => {}} onCancelPayment={onCancelPayment} />);
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    const confirm = screen.getByRole('button', { name: "Confirmer l'annulation" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Motif (obligatoire)'), { target: { value: 'Montant saisi par erreur' } });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    await waitFor(() => expect(onCancelPayment).toHaveBeenCalledWith('p1', 'Montant saisi par erreur'));
  });
});
