'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { isPageUnloadAllowed, registerNavigationGuard, requestNavigation } from '@/lib/navigation-guard';

export interface UnsavedChangesGuardOptions {
  isDirty: boolean;
  message?: string;
}

export interface UnsavedChangesGuardResult {
  /** À passer à `UnsavedChangesDialog` : sans cette fenêtre, la confirmation n'est jamais visible. */
  showPrompt: boolean;
  confirmLeave: () => void;
  cancelLeave: () => void;
  /** Exécute l'action, après confirmation si la saisie n'est pas enregistrée. */
  guardNavigation: (proceed: () => void) => void;
}

/**
 * Garde contre la perte d'une saisie non enregistrée (ADR-0106).
 * - Fermeture ou rechargement de la fenêtre : `beforeunload` (confirmé par main/window.js dans Electron).
 * - Navigation dans l'application (menu, Ctrl+K, « Retour », Échap) : `lib/navigation-guard.ts`.
 *
 * L'écran qui l'utilise doit afficher `<UnsavedChangesDialog {...guard} />`.
 */
export function useUnsavedChangesGuard({
  isDirty,
  message = 'Vous avez des modifications non enregistrées. Voulez-vous vraiment quitter ?',
}: UnsavedChangesGuardOptions): UnsavedChangesGuardResult {
  const [showPrompt, setShowPrompt] = useState(false);
  const pendingRef = useRef<{ proceed: () => void; cancel?: () => void } | null>(null);

  useEffect(() => {
    if (!isDirty) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (isPageUnloadAllowed()) return;
      event.preventDefault();
      event.returnValue = message;
      return message;
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isDirty, message]);

  useEffect(() => {
    if (!isDirty) return;
    return registerNavigationGuard({
      ask: (proceed, cancel) => {
        // Une nouvelle demande remplace la précédente, qui est abandonnée.
        pendingRef.current?.cancel?.();
        pendingRef.current = { proceed, cancel };
        setShowPrompt(true);
      },
    });
  }, [isDirty]);

  const guardNavigation = useCallback((proceed: () => void) => requestNavigation(proceed), []);

  const confirmLeave = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setShowPrompt(false);
    pending?.proceed();
  }, []);

  const cancelLeave = useCallback(() => {
    const pending = pendingRef.current;
    pendingRef.current = null;
    setShowPrompt(false);
    pending?.cancel?.();
  }, []);

  return { showPrompt, confirmLeave, cancelLeave, guardNavigation };
}
