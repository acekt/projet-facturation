"use client"

import * as React from "react"

export interface PendingCommandNavigation {
  page: string
  searchQuery?: string
  statusFilter?: string
  /** « create » : ouvre directement le formulaire de création de la page. */
  action?: "create"
}

let pendingNavigation: PendingCommandNavigation | null = null
let globalNavigateCallback: ((page: string) => void) | null = null

const COMMAND_NAV_EVENT = "facturier:command-navigate"

/** Oublie la demande en attente : l'utilisateur a choisi de rester sur sa saisie. */
export function clearPendingCommandNavigation(): void {
  pendingNavigation = null
}

export function registerGlobalCommandNavigator(onNavigate: (page: string) => void): void {
  globalNavigateCallback = onNavigate
}

export function dispatchCommandNavigation(
  onNavigate: ((page: string) => void) | undefined,
  page: string,
  searchQuery?: string,
  statusFilter?: string,
  action?: PendingCommandNavigation["action"]
): void {
  const detail: PendingCommandNavigation = { page, searchQuery, statusFilter, ...(action ? { action } : {}) }
  pendingNavigation = searchQuery !== undefined || statusFilter !== undefined || action ? detail : null
  const nav = onNavigate || globalNavigateCallback
  if (nav) {
    nav(page)
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent<PendingCommandNavigation>(COMMAND_NAV_EVENT, { detail }))
  }
}

export interface CommandFilterHandlers {
  setSearchQuery: (query: string) => void
  setStatusFilter?: (status: string) => void
  /**
   * Remet TOUS les filtres de la page à zéro (année, catégorie, statut…) avant d'appliquer la recherche demandée.
   * Sans cela, un filtre laissé actif (année 2024) masquait le document demandé depuis Ctrl+K ou une notification.
   */
  resetFilters?: () => void
  /** Ouvre le formulaire de création de la page. */
  onCreate?: () => void
}

/** Applique à une page la recherche demandée par Ctrl+K, une notification ou l'assistant. */
export function useCommandFilter(pageKey: string, handlers: CommandFilterHandlers): void {
  const handlersRef = React.useRef(handlers)
  React.useEffect(() => {
    handlersRef.current = handlers
  })

  React.useEffect(() => {
    const apply = (request: PendingCommandNavigation | null | undefined) => {
      if (!request || request.page !== pageKey) return
      pendingNavigation = null
      const { setSearchQuery, setStatusFilter, resetFilters, onCreate } = handlersRef.current
      if (request.searchQuery !== undefined || request.statusFilter !== undefined) {
        resetFilters?.()
        if (request.searchQuery !== undefined) setSearchQuery(request.searchQuery)
        if (request.statusFilter !== undefined) setStatusFilter?.(request.statusFilter)
      }
      if (request.action === "create") onCreate?.()
    }

    apply(pendingNavigation)
    const handler = (event: Event) => apply((event as CustomEvent<PendingCommandNavigation>).detail)
    window.addEventListener(COMMAND_NAV_EVENT, handler)
    return () => window.removeEventListener(COMMAND_NAV_EVENT, handler)
  }, [pageKey])
}
