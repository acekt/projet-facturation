"use client"

import * as React from "react"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"

interface DocumentFiltersOptions {
  /** « Nouvel avoir » demandé depuis une autre page. */
  onCreate?: () => void
  /** Une recherche vient de Ctrl+K ou d'une notification : la page referme ce qui cacherait la liste. */
  onRequest?: () => void
  defaultSort?: string
}

/** Recherche, état, année et tri d'une liste, avec les demandes venues de Ctrl+K ou d'une notification. */
export function useDocumentFilters(pageKey: string, { onCreate, onRequest, defaultSort = "recent" }: DocumentFiltersOptions = {}) {
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [statusFilter, setStatusFilter] = React.useState("all")
  const [yearFilter, setYearFilter] = React.useState("all")
  const [sortBy, setSortBy] = React.useState(defaultSort)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setStatusFilter("all")
    setYearFilter("all")
  }, [])
  useCommandFilter(pageKey, {
    setSearchQuery,
    setStatusFilter,
    resetFilters: () => {
      resetFilters()
      onRequest?.()
    },
    onCreate,
  })

  return {
    searchQuery,
    setSearchQuery,
    debouncedSearch,
    statusFilter,
    setStatusFilter,
    yearFilter,
    setYearFilter,
    sortBy,
    setSortBy,
    resetFilters,
    // Ce que vise le champ de recherche tout de suite (et non 200 ms plus tard) : évite d'annoncer une liste vide à tort.
    isFiltered: searchQuery.trim() !== "" || statusFilter !== "all" || yearFilter !== "all",
    /** Change avec tout ce qui modifie la liste (voir `useListPage`). */
    resetKey: [debouncedSearch, statusFilter, yearFilter, sortBy].join("|"),
  }
}
