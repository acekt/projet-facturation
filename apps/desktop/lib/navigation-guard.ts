"use client"

/**
 * Garde de navigation commune à l'application (ADR-0106).
 *
 * Un formulaire en cours de saisie s'enregistre ici. Le menu latéral, Ctrl+K, les notifications, l'assistant et le
 * bouton « Retour » passent tous par `requestNavigation` : une saisie n'est plus perdue par un simple clic ailleurs.
 */
export interface NavigationGuard {
  /** Demande confirmation, puis appelle `proceed` (quitter) ou `cancel` (rester). */
  ask: (proceed: () => void, cancel?: () => void) => void
}

let activeGuard: NavigationGuard | null = null
let unloadAllowed = false

/** Enregistre la garde du formulaire affiché ; retourne la fonction qui la retire. */
export function registerNavigationGuard(guard: NavigationGuard): () => void {
  activeGuard = guard
  return () => {
    if (activeGuard === guard) activeGuard = null
  }
}

/** Exécute `proceed` tout de suite, ou après confirmation si une saisie n'est pas enregistrée. */
export function requestNavigation(proceed: () => void, cancel?: () => void): void {
  if (activeGuard) activeGuard.ask(proceed, cancel)
  else proceed()
}

export function hasUnsavedChanges(): boolean {
  return activeGuard !== null
}

/**
 * À appeler juste avant une sortie déjà décidée (déconnexion confirmée, session expirée, redémarrage) : la page peut
 * se décharger sans nouvel avertissement. Sans cela, Electron bloquait la redirection vers la connexion.
 */
export function allowPageUnload(): void {
  unloadAllowed = true
}

export function isPageUnloadAllowed(): boolean {
  return unloadAllowed
}

/** Réservé aux tests. */
export function resetNavigationGuard(): void {
  activeGuard = null
  unloadAllowed = false
}
