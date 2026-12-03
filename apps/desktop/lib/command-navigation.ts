"use client"

import * as React from "react"

export interface PendingCommandNavigation {
  page: string
  searchQuery?: string
  statusFilter?: string
}

let pendingNavigation: PendingCommandNavigation | null = null
let globalNavigateCallback: ((page: string) => void) | null = null

const COMMAND_NAV_EVENT = "facturier:command-navigate"

export function registerGlobalCommandNavigator(onNavigate: (page: string) => void): void {
  globalNavigateCallback = onNavigate
}

export function dispatchCommandNavigation(
  onNavigate: ((page: string) => void) | undefined,
  page: string,
  searchQuery?: string,
  statusFilter?: string
): void {
  if (searchQuery !== undefined || statusFilter !== undefined) {
    pendingNavigation = { page, searchQuery, statusFilter }
  } else {
    pendingNavigation = null
  }
  const nav = onNavigate || globalNavigateCallback
  if (nav) {
    nav(page)
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent<PendingCommandNavigation>(COMMAND_NAV_EVENT, {
        detail: { page, searchQuery, statusFilter },
      })
    )
  }
}

export function useCommandFilter(
  pageKey: string,
  setSearchQuery: (query: string) => void,
  setStatusFilter?: (status: string) => void
): void {
  React.useEffect(() => {
    if (pendingNavigation && pendingNavigation.page === pageKey) {
      if (pendingNavigation.searchQuery !== undefined) {
        setSearchQuery(pendingNavigation.searchQuery)
      }
      if (pendingNavigation.statusFilter !== undefined && setStatusFilter) {
        setStatusFilter(pendingNavigation.statusFilter)
      }
      pendingNavigation = null
    }

    const handler = (event: Event) => {
      const custom = event as CustomEvent<PendingCommandNavigation>
      if (custom.detail?.page === pageKey) {
        if (custom.detail.searchQuery !== undefined) {
          setSearchQuery(custom.detail.searchQuery)
        }
        if (custom.detail.statusFilter !== undefined && setStatusFilter) {
          setStatusFilter(custom.detail.statusFilter)
        }
        pendingNavigation = null
      }
    }

    window.addEventListener(COMMAND_NAV_EVENT, handler)
    return () => window.removeEventListener(COMMAND_NAV_EVENT, handler)
  }, [pageKey, setSearchQuery, setStatusFilter])
}


