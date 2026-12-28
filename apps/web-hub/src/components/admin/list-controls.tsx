"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { Download, RefreshCw, Search } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { cn } from "@workspace/ui/lib/utils";
import { refreshHubAction } from "@/app/admin/actions";
import { useToast } from "@/components/admin/toast-context";
import { TABLE } from "@/components/admin/table-classes";

/**
 * Commandes communes des listes du Hub (ADR-0106) : recherche, filtres, export et actualisation avaient sur chaque
 * écran leur propre dessin, leurs propres mots et leur propre comportement.
 */

export function SearchField({ value, onChange, placeholder, className }: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={cn("relative w-full sm:w-72", className)}>
      <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" aria-hidden="true" />
      <Input
        type="search"
        aria-label={placeholder.replace(/\s*(\.{3}|…)$/, "")}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 pl-9 rounded-xl bg-secondary/50 text-xs md:text-xs text-ellipsis"
      />
    </div>
  );
}

export interface FilterOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function FilterChips<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<FilterOption<T>>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-1 bg-secondary/50 border border-border p-1 rounded-xl">
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(o.value)}
            className={cn(
              "px-3 py-1 rounded-lg border text-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected ? "bg-card text-foreground font-semibold border-border shadow-xs" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {o.label}
            {o.count !== undefined && <span className="ml-1.5 tabular-nums text-muted-foreground font-normal">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function ExportButton({ onClick, disabled }: { onClick: () => void; disabled?: boolean }) {
  return (
    <Button type="button" variant="outline" size="sm" className="text-xs" onClick={onClick} disabled={disabled} title={disabled ? "Rien à exporter" : undefined}>
      <Download className="h-3.5 w-3.5" aria-hidden="true" />
      Exporter en CSV
    </Button>
  );
}

/** L'icône tourne tant que le serveur n'a pas répondu (elle s'arrêtait après un délai fixe de 0,8 s). */
export function RefreshButton() {
  const toast = useToast();
  const [pending, startTransition] = useTransition();
  const refresh = () =>
    startTransition(async () => {
      try {
        await refreshHubAction();
      } catch {
        toast.error("Actualisation impossible", "Vérifiez votre connexion, puis réessayez.");
      }
    });
  return (
    <Button type="button" variant="outline" size="sm" className="text-xs" disabled={pending} aria-busy={pending} onClick={refresh}>
      <RefreshCw className={cn("h-3.5 w-3.5", pending && "animate-spin")} aria-hidden="true" />
      {pending ? "Actualisation…" : "Actualiser"}
    </Button>
  );
}


export function EmptyRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="py-12 px-4 text-center text-muted-foreground">{children}</td>
    </tr>
  );
}

export const PAGE_SIZE = 25;

/**
 * Découpe une liste en pages. Changer un filtre (`resetKey`) ramène à la première page ; une liste devenue plus courte
 * n'affiche jamais une page vide.
 */
export function usePagedRows<T>(rows: T[], resetKey: string, itemLabel: readonly [string, string]): { pageRows: T[]; pager: ReactNode } {
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [resetKey]);
  const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, totalPages);
  return {
    pageRows: rows.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE),
    pager: <Pagination currentPage={current} totalPages={totalPages} onPageChange={setPage} totalItems={rows.length} itemLabel={itemLabel} />,
  };
}

/** Onglets d'une page dont la vue peut être demandée par l'adresse. */
export function SectionTabs<T extends string>({ label, tabs, value, onChange }: {
  label: string;
  tabs: ReadonlyArray<{ value: T; label: string; count?: number }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex items-center gap-6 border-b border-border overflow-x-auto">
      {tabs.map((t) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            type="button"
            aria-pressed={selected}
            onClick={() => onChange(t.value)}
            className={cn(
              "pb-3 pt-1 -mb-px border-b-2 text-sm font-medium whitespace-nowrap cursor-pointer transition-colors rounded-t focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              selected ? "border-primary text-primary" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.count !== undefined && <span className="ml-1.5 text-xs font-normal tabular-nums text-muted-foreground">{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}
