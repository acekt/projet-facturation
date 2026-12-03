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
import { QUOTE_STATUS } from '@/lib/constants';

interface QuoteFiltersProps {
  searchQuery: string;
  setSearchQuery: (query: string) => void;
  statusFilter: string;
  setStatusFilter: (status: string) => void;
}

export function QuoteFilters({
  searchQuery,
  setSearchQuery,
  statusFilter,
  setStatusFilter,
}: QuoteFiltersProps) {
  return (
    <div className="flex flex-col sm:flex-row gap-4 mb-4">
      <div className="flex-1">
        <SearchBar
          placeholder="Rechercher un devis (numéro, client)..."
          value={searchQuery}
          onChange={setSearchQuery}
          viewFormatKey="quotes"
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
            <SelectItem value="all" className="text-xs font-medium">Tous</SelectItem>
            <SelectItem value={QUOTE_STATUS.EN_ATTENTE} className="text-xs">En Attente</SelectItem>
            <SelectItem value={QUOTE_STATUS.CONVERTI} className="text-xs">Converti</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
