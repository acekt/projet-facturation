import '@testing-library/jest-dom';
import * as React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '@/components/features/common/ConfirmDialog';
import { NumberField, parseNumberInput } from '@/components/features/common/NumberField';
import { useSetupWizard } from '@/app/setup/hooks/useSetupWizard';
import { clearPendingCommandNavigation, dispatchCommandNavigation, useCommandFilter } from '@/lib/command-navigation';

/** Composants partagés par tous les écrans et formulaire d'installation (ADR-0106). */
const setupApp = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/setup.actions', () => ({ setupApp }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

afterEach(() => { cleanup(); clearPendingCommandNavigation(); });

describe('Champ numérique', () => {
  it.each([
    ['1 500 000', false, 1_500_000], ['1.500', false, 1500], ['1.500.000', false, 1_500_000], ['1.500,00', false, 1500],
    ['25000 FCFA', false, 25_000], ['', false, 0], ['abc', false, null], ['-5', false, null], ['1,5', true, 1.5], ['1.500', true, 1.5],
  ])('« %s » (décimales : %s) → %s', (raw, decimals, value) => expect(parseNumberInput(raw, decimals)).toBe(value));

  it('ne laisse pas de zéro devant, ignore les lettres, met en forme en sortant', async () => {
    const user = userEvent.setup();
    const Field = () => {
      const [value, setValue] = React.useState(0);
      return <NumberField aria-label="Montant" value={value} onValueChange={setValue} />;
    };
    render(<Field />);
    const input = screen.getByLabelText('Montant') as HTMLInputElement;
    await user.click(input);
    await user.clear(input);
    await user.type(input, '15x000');
    expect(input.value).toBe('15000');
    fireEvent.blur(input);
    expect(input.value).toBe('15 000');
  });
});

describe('Fenêtre de confirmation', () => {
  it('bloque le double clic, reste ouverte sur un échec, se ferme sur un succès', async () => {
    let finish: (ok: boolean) => void = () => {};
    const onConfirm = vi.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
    const onOpenChange = vi.fn();
    render(<ConfirmDialog open onOpenChange={onOpenChange} title="Supprimer ?" description="…" confirmLabel="Supprimer" pendingLabel="Suppression…" onConfirm={onConfirm} />);
    const button = screen.getByRole('button', { name: 'Supprimer' });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Suppression…' })).toBeDisabled();
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' });
    expect(onOpenChange).not.toHaveBeenCalled();
    await act(async () => finish(false));
    expect(onOpenChange).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer' }));
    await act(async () => finish(true));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});

describe('Recherche demandée depuis Ctrl+K ou une notification', () => {
  const mount = () => {
    const calls: string[] = [];
    renderHook(() => useCommandFilter('invoices', {
      setSearchQuery: (q) => calls.push(`q:${q}`), setStatusFilter: (s) => calls.push(`s:${s}`),
      resetFilters: () => calls.push('reset'), onCreate: () => calls.push('create'),
    }));
    return calls;
  };
  it('remet les filtres à zéro avant d’appliquer la recherche, même si la page s’ouvre après', () => {
    dispatchCommandNavigation(vi.fn(), 'invoices', 'FAC-001', 'all');
    expect(mount()).toEqual(['reset', 'q:FAC-001', 's:all']);
    // La demande est consommée : rouvrir la page ne la rejoue pas.
    expect(mount()).toEqual([]);
  });
  it('ne touche pas une autre page, et ouvre la création sans changer les filtres', () => {
    const calls = mount();
    act(() => dispatchCommandNavigation(vi.fn(), 'quotes', 'DEV-001'));
    act(() => dispatchCommandNavigation(vi.fn(), 'invoices', undefined, undefined, 'create'));
    expect(calls).toEqual(['create']);
  });
});

describe('Installation', () => {
  const submit = { preventDefault: () => {} } as React.FormEvent;
  beforeEach(() => { setupApp.mockReset().mockResolvedValue({ success: false, error: 'Données invalides', details: { iban: ['IBAN refusé'] } }); });
  const start = () => renderHook(() => useSetupWizard()).result;
  const fillAll = (w: ReturnType<typeof start>) => {
    act(() => w.current.handleCompanyNameChange('Société Générale du Gabon SARL'));
    act(() => { w.current.handleAdminNameChange('Hélène Ondo'); w.current.setEmail('h@ondo.ga'); w.current.setPassword('Motdepasse1'); });
  };

  it('place chaque erreur sous son champ et ouvre l’onglet concerné', () => {
    const w = start();
    act(() => w.current.goToAdmin());
    expect(w.current.step).toBe(1);
    expect(w.current.errors.companyName).toBeTruthy();
    fillAll(w);
    act(() => { w.current.setCompanyTab('identity'); w.current.setIban('4000'); });
    act(() => w.current.goToAdmin());
    expect(w.current.companyTab).toBe('bank');
    expect(Object.keys(w.current.errors)).toEqual(['iban']);
  });

  it('propose le code et l’identifiant, sans écraser ceux qui ont été saisis', () => {
    const w = start();
    fillAll(w);
    expect(w.current.companyCode).toBe('SGG');
    expect(w.current.username).toBe('h.ondo');
    act(() => { w.current.setIsCodeCustom(true); w.current.setCompanyCode('ABC'); });
    act(() => w.current.handleCompanyNameChange('Autre nom'));
    expect(w.current.companyCode).toBe('ABC');
  });

  it('enregistre le délai, le mode de règlement et la ville choisis', async () => {
    const w = start();
    fillAll(w);
    act(() => { w.current.setPaymentDelay('À 60 jours'); w.current.setPaymentMode('Chèque'); w.current.handleSelectCity('Port-Gentil'); });
    expect(w.current.city).toBe('Port-Gentil');
    await act(async () => w.current.handleSubmit(submit));
    expect(setupApp).toHaveBeenCalledTimes(1);
    const sent = setupApp.mock.calls[0][0];
    expect(sent.mentionsLegales).toContain('À 60 jours');
    expect(sent.mentionsLegales).toContain('Chèque');
    expect(sent.address).toContain('Port-Gentil');
  });

  it('un refus du serveur s’affiche sur le champ, et le bouton redevient disponible', async () => {
    const w = start();
    fillAll(w);
    await act(async () => w.current.handleSubmit(submit));
    await waitFor(() => expect(w.current.loading).toBe(false));
    expect(w.current.errors.iban).toBe('IBAN refusé');
    expect(w.current.companyTab).toBe('bank');
    expect(w.current.step).toBe(1);
  });
});
