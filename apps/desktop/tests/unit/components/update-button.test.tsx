/** @vitest-environment jsdom */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';

const createBackupBeforeUpdateAction = vi.hoisted(() => vi.fn());
vi.mock('@/app/actions/restore.actions', () => ({ createBackupBeforeUpdateAction }));

import { UpdateButton } from '@/components/layout/update-button';
import { UpdateRestartPrompt } from '@/components/update-restart-prompt';
import { registerNavigationGuard, resetNavigationGuard } from '@/lib/navigation-guard';
import type { IUpdateStatusPayload } from '@/types/electron';

/** Mise à jour depuis le bouton (ADR-0107) : un clic, un compte à rebours, jamais de saisie perdue en silence. */
let push: (state: IUpdateStatusPayload) => void;
let updater: Record<string, ReturnType<typeof vi.fn>>;

async function open(initial: IUpdateStatusPayload) {
  updater.getState.mockResolvedValue(initial);
  render(<><UpdateButton /><UpdateRestartPrompt /></>);
  await act(async () => {});
}
const update = (state: IUpdateStatusPayload) => act(async () => push(state));
const tick = async (seconds: number) => {
  for (let i = 0; i < seconds; i++) await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
};

beforeEach(() => {
  vi.useFakeTimers();
  createBackupBeforeUpdateAction.mockReset().mockResolvedValue({ success: true });
  updater = {
    getState: vi.fn(),
    check: vi.fn(),
    download: vi.fn(async () => ({ success: true })),
    install: vi.fn(async () => ({ success: true })),
    postpone: vi.fn(async () => ({ success: true })),
    onStatus: vi.fn((cb: typeof push) => { push = cb; return () => {}; }),
    onProgress: vi.fn(() => () => {}),
  };
  (window as unknown as { electron: unknown }).electron = { updater };
});

afterEach(() => {
  cleanup();
  resetNavigationGuard();
  vi.useRealTimers();
  delete (window as unknown as { electron?: unknown }).electron;
});

describe('Bouton « Mettre à jour »', () => {
  it.each<IUpdateStatusPayload>([{ status: 'idle' }, { status: 'not-available' }, { status: 'error', error: 'Hors ligne' }])(
    'reste caché sans nouvelle version ($status)',
    async (state) => {
      await open(state);
      expect(screen.queryByRole('button')).toBeNull();
    }
  );

  it('apparaît pour une version trouvée avant l’ouverture de l’écran, et un clic lance tout', async () => {
    await open({ status: 'available', version: '1.2.0' });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Mettre à jour' })); });
    expect(updater.download).toHaveBeenCalledWith({ restartWhenReady: true });
  });

  it('affiche la progression, puis permet de réessayer après une coupure', async () => {
    await open({ status: 'downloading', version: '1.2.0', percent: 41.6 });
    expect(screen.getByRole('button', { name: /^Téléchargement 42\s%$/ })).toBeDisabled();
    await update({ status: 'error', version: '1.2.0', error: 'Coupure' });
    expect(screen.getByRole('button', { name: 'Réessayer la mise à jour' })).toBeEnabled();
  });

  it('mise à jour déjà téléchargée : le clic redémarre, mais demande d’abord confirmation si une saisie est en cours', async () => {
    await open({ status: 'downloaded', version: '1.2.0', restartWhenReady: false });
    const ask = vi.fn();
    const release = registerNavigationGuard({ ask });
    fireEvent.click(screen.getByRole('button', { name: 'Redémarrer et installer' }));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(updater.install).not.toHaveBeenCalled();
    release();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Redémarrer et installer' })); });
    expect(updater.install).toHaveBeenCalledTimes(1);
  });

  it('sauvegarde les données avant de redémarrer', async () => {
    await open({ status: 'downloaded', version: '1.2.0', restartWhenReady: false });
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Redémarrer et installer' })); });
    expect(createBackupBeforeUpdateAction).toHaveBeenCalledTimes(1);
    expect(createBackupBeforeUpdateAction.mock.invocationCallOrder[0]).toBeLessThan(updater.install.mock.invocationCallOrder[0]);
  });
});

describe('Redémarrage après le téléchargement', () => {
  const ready: IUpdateStatusPayload = { status: 'downloaded', version: '1.2.0', restartWhenReady: true };

  it('redémarre tout seul après 10 secondes, une seule fois', async () => {
    await open(ready);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('10 s');
    await tick(9);
    expect(updater.install).not.toHaveBeenCalled();
    await tick(5);
    expect(updater.install).toHaveBeenCalledTimes(1);
  });

  it('« Plus tard » arrête le compte à rebours', async () => {
    await open(ready);
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Plus tard' })); });
    expect(updater.postpone).toHaveBeenCalledTimes(1);
    await update({ ...ready, restartWhenReady: false });
    await tick(15);
    expect(updater.install).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Redémarrer et installer' })).toBeInTheDocument();
  });

  it('ne redémarre jamais tout seul pendant une saisie', async () => {
    registerNavigationGuard({ ask: vi.fn() });
    await open(ready);
    expect(screen.getByRole('alertdialog')).toHaveTextContent('Une saisie est en cours');
    await tick(30);
    expect(updater.install).not.toHaveBeenCalled();
  });

  it('ni quand une fenêtre de saisie est ouverte', async () => {
    const form = document.createElement('div');
    form.setAttribute('role', 'dialog');
    document.body.appendChild(form);
    await open(ready);
    await tick(30);
    expect(updater.install).not.toHaveBeenCalled();
    form.remove();
  });

  it('explique la fermeture pendant l’installation', async () => {
    await open({ status: 'installing', version: '1.2.0' });
    expect(screen.getByRole('alertdialog')).toHaveTextContent('se rouvre tout seul');
  });
});
