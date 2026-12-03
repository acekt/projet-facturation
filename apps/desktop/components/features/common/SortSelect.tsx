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

export type UniversalSortOption =
  | "recent"
  | "oldest"
  | "amount_desc"
  | "amount_asc"
  | "alpha_asc";

export const DOCUMENT_YEAR_OPTIONS = [
  { value: "all", label: "Toutes les années (2023–2026)" },
  { value: "2026", label: "Année 2026" },
  { value: "2025", label: "Année 2025" },
  { value: "2024", label: "Année 2024" },
  { value: "2023", label: "Année 2023" },
] as const;

/** Sorts documents (invoices, quotes, credit notes) according to the active SortSelect option. */
export function sortDocumentsByOption<
  T extends { total?: number; clientName?: string; date?: string; createdAt?: string }
>(items: T[], sortBy: string): T[] {
  return [...items].sort((a, b) => {
    if (sortBy === "amount_desc") return (b.total || 0) - (a.total || 0);
    if (sortBy === "amount_asc") return (a.total || 0) - (b.total || 0);
    if (sortBy === "alpha_asc") {
      return (a.clientName || "").localeCompare(b.clientName || "", "fr", { sensitivity: "base" });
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
  className?: string;
}

export function SortSelect({
  value,
  onValueChange,
  type = "currency",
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

  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger
        className={cn(
          "w-full sm:w-[210px] h-10 rounded-xl text-xs bg-card border-border shadow-xs",
          className
        )}
      >
        <div className="flex items-center gap-2 truncate">
          <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <SelectValue placeholder="Trier par..." />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        <SelectItem value="recent">Plus récents d&apos;abord</SelectItem>
        <SelectItem value="oldest">Plus anciens d&apos;abord</SelectItem>
        <SelectItem value="amount_desc">{highLabel}</SelectItem>
        <SelectItem value="amount_asc">{lowLabel}</SelectItem>
        <SelectItem value="alpha_asc">Alphabétique (A-Z)</SelectItem>
      </SelectContent>
    </Select>
  );
}

export interface YearSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  className?: string;
}

export function YearSelect({ value, onValueChange, className }: YearSelectProps) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger
        aria-label="Filtrer par année"
        className={cn(
          "w-full sm:w-[250px] h-10 rounded-xl bg-card border-border text-xs font-semibold shrink-0",
          className
        )}
      >
        <div className="flex items-center gap-2 truncate">
          <Calendar className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <SelectValue placeholder="Année" />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-border">
        {DOCUMENT_YEAR_OPTIONS.map((opt) => (
          <SelectItem key={opt.value} value={opt.value} className="text-xs font-medium">
            {opt.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

