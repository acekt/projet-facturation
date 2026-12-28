"use client";

import * as React from "react";
import { ArrowUpDown, Calendar } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { cn } from "@/lib/utils";
import { FILTER_VALUE_CLASS } from "@/components/features/common/ListPanel";
import { compareText } from "@/lib/utils/text";
import { useActivityYears } from "@/lib/hooks/useActivityYears";

export type UniversalSortOption =
  | "recent"
  | "oldest"
  | "amount_desc"
  | "amount_asc"
  | "alpha_asc";

const ALL_SORT_OPTIONS: readonly UniversalSortOption[] = ["recent", "oldest", "amount_desc", "amount_asc", "alpha_asc"];

/** Sorts documents (invoices, quotes, credit notes) according to the active SortSelect option. */
export function sortDocumentsByOption<
  T extends { total?: number; clientName?: string; date?: string; createdAt?: string }
>(items: T[], sortBy: string): T[] {
  return [...items].sort((a, b) => {
    if (sortBy === "amount_desc") return (b.total || 0) - (a.total || 0);
    if (sortBy === "amount_asc") return (a.total || 0) - (b.total || 0);
    if (sortBy === "alpha_asc") {
      return compareText(a.clientName, b.clientName);
    }
    const tA = new Date(a.date || a.createdAt || 0).getTime();
    const tB = new Date(b.date || b.createdAt || 0).getTime();
    return sortBy === "oldest" ? tA - tB : tB - tA;
  });
}

export interface SortSelectProps {
  value: string;
  onValueChange: (value: any) => void;
  type?: "currency" | "quantity" | "standard";
  /** Tris réellement pris en charge par la page (par défaut : tous). Ne jamais proposer un tri sans effet. */
  options?: readonly UniversalSortOption[];
  className?: string;
}

export function SortSelect({
  value,
  onValueChange,
  type = "currency",
  options = ALL_SORT_OPTIONS,
  className,
}: SortSelectProps) {
  const highLabel =
    type === "quantity"
      ? "Quantité décroissante"
      : type === "standard"
      ? "Valeur décroissante"
      : "Montant décroissant";

  const lowLabel =
    type === "quantity"
      ? "Quantité croissante"
      : type === "standard"
      ? "Valeur croissante"
      : "Montant croissant";

  const labels: Record<UniversalSortOption, string> = {
    recent: "Plus récents d'abord",
    oldest: "Plus anciens d'abord",
    amount_desc: highLabel,
    amount_asc: lowLabel,
    alpha_asc: "Alphabétique (A-Z)",
  };

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger
        aria-label="Trier la liste"
        className={cn(
          "w-[185px] h-10 rounded-xl text-xs font-medium bg-card border-border shrink-0",
          className
        )}
      >
        <div className={FILTER_VALUE_CLASS}>
          <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <SelectValue placeholder="Trier par..." />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        {options.map((opt) => (
          <SelectItem key={opt} value={opt} className="text-xs">
            {labels[opt]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export interface YearSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

/** Filtre par année : les années viennent des documents de l'entreprise (aucune année écrite en dur). */
export function YearSelect({ value, onValueChange, className }: YearSelectProps) {
  const years = useActivityYears();
  // Une année choisie qui n'a plus aucun document reste dans la liste, sinon le champ s'afficherait vide.
  const options = value !== "all" && !years.includes(value) ? [value, ...years] : years;
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger
        aria-label="Filtrer par année"
        className={cn(
          "w-[178px] h-10 rounded-xl bg-card border-border text-xs font-medium shrink-0",
          className
        )}
      >
        <div className={FILTER_VALUE_CLASS}>
          <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <SelectValue placeholder="Année" />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        <SelectItem value="all" className="text-xs">Toutes les années</SelectItem>
        {options.map((year) => (
          <SelectItem key={year} value={year} className="text-xs">
            {`Année ${year}`}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

