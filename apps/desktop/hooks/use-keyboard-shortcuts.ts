'use client';

import { useEffect } from 'react';

export interface KeyboardShortcutHandlers {
  onSave?: () => void | Promise<void>;
  onNew?: () => void | Promise<void>;
  onEscape?: () => void;
  enabled?: boolean;
}

/**
 * Une fenêtre (dialogue, confirmation, liste ouverte) est affichée par-dessus la page : les raccourcis de la page ne
 * doivent pas agir derrière elle. Avant, Ctrl+S émettait la facture pendant l'aperçu et Échap quittait l'éditeur en
 * même temps que la fenêtre.
 */
function isOverlayOpen(): boolean {
  return document.querySelector(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="listbox"][data-state="open"], [role="menu"][data-state="open"]'
  ) !== null;
}

/**
 * Hook ergonomique de raccourcis clavier applicatifs (Loi de Fitts & Efficacité Métier).
 * - Ctrl+S / Cmd+S : Enregistrer le formulaire actif ou déclencher l'action de sauvegarde.
 * - Ctrl+N / Cmd+N : Créer un nouvel élément (nouvelle facture, nouveau devis, etc.).
 * - Échap : Fermer ou annuler l'action en cours.
 */
export function useKeyboardShortcuts({
  onSave,
  onNew,
  onEscape,
  enabled = true,
}: KeyboardShortcutHandlers): void {
  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      const isModifierPressed = event.ctrlKey || event.metaKey;

      if (isModifierPressed && event.key.toLowerCase() === 's') {
        if (onSave) {
          // Toujours retenir le « Enregistrer la page » du navigateur, même quand le raccourci est suspendu.
          event.preventDefault();
          event.stopPropagation();
          if (!isOverlayOpen()) void onSave();
        }
      } else if (isModifierPressed && event.key.toLowerCase() === 'n') {
        if (onNew) {
          event.preventDefault();
          event.stopPropagation();
          if (!isOverlayOpen()) void onNew();
        }
      } else if (event.key === 'Escape') {
        if (onEscape && !isOverlayOpen()) {
          event.preventDefault();
          onEscape();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onSave, onNew, onEscape, enabled]);
}

