/**
 * Mission 09, lot 1 (C1) : gardien d'inactivité de l'interface.
 * À l'échéance du délai (Paramètres > Sécurité), la session est fermée avec le motif « inactivité » ;
 * une activité réelle (clavier, souris) repousse l'échéance.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { render, act, cleanup } from '@testing-library/react';

const { mockLogout, mockTouch } = vi.hoisted(() => ({ mockLogout: vi.fn(), mockTouch: vi.fn() }));
vi.mock('@/app/actions/auth.actions', () => ({ logoutUser: mockLogout, touchSessionActivity: mockTouch }));
vi.mock('@/lib/auth/supabaseSession', () => ({ supabaseSession: { logout: vi.fn(async () => {}) } }));

import { SessionIdleGuard } from '@/components/auth/session-idle-guard';
import { useStore } from '@/lib/store';

describe('SessionIdleGuard', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mockLogout.mockResolvedValue({ success: true });
    mockTouch.mockResolvedValue({ success: true, data: { active: true, timeoutMinutes: 15 } });
    Object.defineProperty(window, 'location', { configurable: true, value: { href: '/' } });
    useStore.setState({ user: { id: 'u1', role: 'admin' } as never, settings: { ...useStore.getState().settings, sessionTimeout: 15 } });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  });

  it('ferme la session après le délai sans activité', async () => {
    render(<SessionIdleGuard />);
    await act(async () => { await vi.advanceTimersByTimeAsync(15 * 60_000 + 20_000); });
    expect(mockLogout).toHaveBeenCalledWith('idle');
    expect(window.location.href).toBe('/login?reason=idle');
  });

  it('une activité réelle repousse l\'échéance', async () => {
    render(<SessionIdleGuard />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000); });
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown')); });
    await act(async () => { await vi.advanceTimersByTimeAsync(10 * 60_000); });
    expect(mockLogout).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(6 * 60_000); });
    expect(mockLogout).toHaveBeenCalledWith('idle');
  });

  it('réglage « Jamais » : aucune fermeture', async () => {
    mockTouch.mockResolvedValue({ success: true, data: { active: true, timeoutMinutes: null } });
    useStore.setState({ settings: { ...useStore.getState().settings, sessionTimeout: 0 } });
    render(<SessionIdleGuard />);
    await act(async () => { await vi.advanceTimersByTimeAsync(24 * 60 * 60_000); });
    expect(mockLogout).not.toHaveBeenCalled();
  });

  it('le serveur signale une session déjà expirée : retour à la connexion', async () => {
    mockTouch.mockResolvedValue({ success: true, data: { active: false, timeoutMinutes: 15 } });
    render(<SessionIdleGuard />);
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(mockLogout).toHaveBeenCalledWith('idle');
  });
});
