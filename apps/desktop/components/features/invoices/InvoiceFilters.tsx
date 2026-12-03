import * as React from 'react';
import { Filter } from 'lucide-react';
import { SearchBar } from '@workspace/ui/components/search-bar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { INVOICE_STATUS } from '@/lib/constants';

interface InvoiceFiltersProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  statusFilter: string;
  setStatusFilter: (status: string) => void;
}

export function InvoiceFilters({
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
}: InvoiceFiltersProps) {
  return (
    <div className="flex flex-col sm:flex-row gap-4 mb-4">
      <div className="flex-1">
        <SearchBar
          placeholder="Rechercher une facture (numéro, client)..."
          value={searchQuery}
          onChange={setSearchQuery}
          viewFormatKey="invoices"
        />
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger
            aria-label="Filtrer par statut"
            className="w-full sm:w-[200px] h-10 bg-card border-border text-xs font-medium"
          >
            <div className="flex items-center gap-2 truncate">
              <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <SelectValue placeholder="Tous les statuts" />
            </div>
          </SelectTrigger>
          <SelectContent className="bg-card border-border">
            <SelectItem value="all" className="text-xs font-medium">Toutes</SelectItem>
            <SelectItem value={INVOICE_STATUS.PAID} className="text-xs">Payées</SelectItem>
            <SelectItem value={INVOICE_STATUS.PARTIALLY_PAID} className="text-xs">Partielles</SelectItem>
            <SelectItem value={INVOICE_STATUS.UNPAID} className="text-xs">Non Payées</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
