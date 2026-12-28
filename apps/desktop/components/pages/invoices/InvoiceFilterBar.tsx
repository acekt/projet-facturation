"use client"

import * as React from "react"
import { SortSelect, YearSelect } from "@/components/features/common/SortSelect"
import { FilterSelect, ListToolbar, type FilterOption } from "@/components/features/common/ListPanel"

interface InvoiceFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  statusFilter: string
  onStatusFilterChange: (value: string) => void
  statusOptions: ReadonlyArray<FilterOption>
  yearFilter: string
  onYearFilterChange: (value: string) => void
  sortBy: string
  onSortChange: (value: string) => void
  isFiltered: boolean
  onReset: () => void
}

export function InvoiceFilterBar(props: InvoiceFilterBarProps) {
  return (
    <ListToolbar
      searchPlaceholder="Rechercher (numéro, client, objet)..."
      searchValue={props.searchQuery}
      onSearchChange={props.onSearchChange}
      viewFormatKey="invoices"
      isFiltered={props.isFiltered}
      onReset={props.onReset}
    >
      <FilterSelect
        label="Filtrer par statut"
        value={props.statusFilter}
        onValueChange={props.onStatusFilterChange}
        options={props.statusOptions}
      />
      <YearSelect value={props.yearFilter} onValueChange={props.onYearFilterChange} />
      <SortSelect value={props.sortBy} onValueChange={props.onSortChange} type="currency" />
    </ListToolbar>
  )
}
