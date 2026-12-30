"use client";

import * as React from "react";
import { ArrowDownWideNarrow } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { cn } from "@/lib/utils";
import { FILTER_VALUE_CLASS, TOOLBAR_SELECT_CLASS } from "@/components/features/common/ListPanel";
import { compareText } from "@/lib/utils/text";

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
        className={cn(TOOLBAR_SELECT_CLASS, "[&>svg]:hidden", className)}
      >
        <div className={FILTER_VALUE_CLASS}>
          <ArrowDownWideNarrow className="size-[18px] shrink-0 text-current" />
          <SelectValue placeholder="Trier" />
        </div>
      </SelectTrigger>
      <SelectContent>
        {options.map((opt) => (
          <SelectItem key={opt} value={opt}>
            {labels[opt]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
