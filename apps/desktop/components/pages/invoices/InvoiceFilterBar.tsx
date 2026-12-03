"use client"

import * as React from "react"
import { Filter } from "lucide-react"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { SortSelect, YearSelect } from "@/components/features/common/SortSelect"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"

interface InvoiceFilterBarProps {
  searchQuery: string
  onSearchChange: (value: string) => void
  statusFilter: string
  onStatusFilterChange: (value: string) => void
  yearFilter?: string
  onYearFilterChange?: (value: string) => void
  sortBy?: string
  onSortChange?: (value: string) => void
  filteredCount?: number
  totalCount: number
  draftCount: number
  unpaidCount: number
  paidCount: number
  overdueCount: number
  cancelledCount: number
}

export function InvoiceFilterBar({
  searchQuery,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  yearFilter = "all",
  onYearFilterChange,
  sortBy = "recent",
  onSortChange,
  filteredCount,
  totalCount,
  draftCount,
  unpaidCount,
  paidCount,
  overdueCount,
  cancelledCount,
}: InvoiceFilterBarProps) {
  const normalizedStatusValue =
    statusFilter === "UNPAID" || statusFilter === "PARTIALLY_PAID"
      ? "unpaid_any"
      : statusFilter

  return (
    <div className="flex flex-col lg:flex-row gap-3 items-stretch lg:items-center justify-between w-full">
      <div className="flex-1 min-w-[240px]">
        <SearchBar
          placeholder="Rechercher une facture (numéro, client, email)..."
          value={searchQuery}
          onChange={onSearchChange}
          viewFormatKey="invoices"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
        <Select value={normalizedStatusValue} onValueChange={onStatusFilterChange}>
          <SelectTrigger
            aria-label="Filtrer par statut"
            className="w-full sm:w-[215px] h-10 rounded-xl bg-card border-border text-xs font-medium"
          >
            <div className="flex items-center gap-2 truncate">
              <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <SelectValue placeholder="Tous les statuts" />
            </div>
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            <SelectItem value="all" className="text-xs font-medium">
              Toutes ({totalCount})
            </SelectItem>
            <SelectItem value="draft" className="text-xs">
              Brouillons ({draftCount})
            </SelectItem>
            <SelectItem value="unpaid_any" className="text-xs">
              À encaisser ({unpaidCount})
            </SelectItem>
            <SelectItem value="PAID" className="text-xs">
              Payées ({paidCount})
            </SelectItem>
            <SelectItem value="overdue" className="text-xs">
              En retard ({overdueCount})
            </SelectItem>
            <SelectItem value="cancelled" className="text-xs">
              Annulées ({cancelledCount})
            </SelectItem>
          </SelectContent>
        </Select>
        {onYearFilterChange && (
          <YearSelect value={yearFilter} onValueChange={onYearFilterChange} />
        )}
        {onSortChange && (
          <SortSelect value={sortBy} onValueChange={onSortChange} type="currency" />
        )}
        {typeof filteredCount === "number" && (
          <div className="text-xs text-muted-foreground whitespace-nowrap hidden lg:block font-medium">
            {filteredCount} facture(s)
          </div>
        )}
      </div>
    </div>
  )
}
