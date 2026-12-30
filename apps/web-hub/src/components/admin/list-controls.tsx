"use client";

import { useEffect, useState, useTransition, type ReactNode } from "react";
import { ArrowDownWideNarrow, Download, ListFilter, RefreshCw, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select";
import { cn } from "@workspace/ui/lib/utils";
import { refreshHubAction } from "@/app/admin/actions";
import { useToast } from "@/components/admin/toast-context";

/**
 * Commandes communes des listes du Hub (ADR-0106) : export, actualisation et pagination avaient sur chaque écran leur
 * propre dessin, leurs propres mots et leur propre comportement.
 */

export function ExportButton({ onClick, disabled, besidePrimary = false }: {
  onClick: () => void;
  disabled?: boolean;
  /** À côté du bouton principal de la page : l'icône seule sur un téléphone, pour tenir sur une ligne. */
  besidePrimary?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      onClick={onClick}
      disabled={disabled}
      title={disabled ? "Rien à exporter" : "Fichier CSV, à ouvrir avec Excel"}
      className={cn(besidePrimary && "max-sm:w-(--commande) max-sm:px-0 max-sm:has-[>svg]:px-0")}
    >
      <Download aria-hidden="true" />
      <span className={cn(besidePrimary && "max-sm:sr-only")}>Exporter</span>
    </Button>
  );
}

/** L'icône tourne tant que le serveur n'a pas répondu (elle s'arrêtait après un délai fixe de 0,8 s). */
export function RefreshButton({ variant = "outline" }: { variant?: "outline" | "glass" }) {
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
    <Button
      type="button"
      variant={variant}
      size="icon"
      disabled={pending}
      aria-busy={pending}
      aria-label={pending ? "Actualisation en cours" : "Actualiser"}
      title="Actualiser"
      onClick={refresh}
      className={cn(variant === "glass" && "rounded-full")}
    >
      <RefreshCw className={cn("size-4.5", pending && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
    </Button>
  );
}

interface QuietSelectProps<T extends string> {
  value: T;
  onChange: (value: T) => void;
  options: ReadonlyArray<{ value: T; label: string }>;
}

/** Réglage discret d'une liste : une icône et le choix en cours ; l'icône seule quand la liste est étroite. */
function QuietSelect<T extends string>({ label, icon: Icon, value, onChange, options }: QuietSelectProps<T> & { label: string; icon: LucideIcon }) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as T)}>
      <SelectTrigger
        aria-label={label}
        className="max-w-57.5 shrink-0 border-transparent bg-transparent px-3 font-semibold hover:border-transparent hover:bg-primary-light hover:text-primary [&>svg]:hidden"
      >
        <span className="flex min-w-0 items-center gap-2 [&>[data-slot=select-value]]:truncate @max-[559px]/liste:[&>[data-slot=select-value]]:sr-only">
          <Icon className="size-4.5 shrink-0 text-current" aria-hidden="true" />
          <SelectValue />
        </span>
      </SelectTrigger>
      <SelectContent align="end">
        {options.map((option) => <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

/** Ordre d'une liste. Seuls les tris que la page sait faire sont proposés. */
export function SortSelect<T extends string>(props: QuietSelectProps<T>) {
  return <QuietSelect label="Trier la liste" icon={ArrowDownWideNarrow} {...props} />;
}

/** Filtre secondaire d'une liste, à côté de la recherche. */
export function FilterSelect<T extends string>(props: QuietSelectProps<T> & { /** « Gravité ». */ label: string }) {
  return <QuietSelect icon={ListFilter} {...props} />;
}

/** Liste d'une page : commandes, lignes, pagination, sur une seule surface. */
export function ListPanel({ label, toolbar, pager, children, className }: {
  /** Nom de la liste pour les lecteurs d'écran, quand elle n'a pas de titre visible. */
  label?: string;
  toolbar?: ReactNode;
  pager?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section aria-label={label} className={cn("@container/liste panel min-w-0 overflow-hidden", className)}>
      {toolbar && <div className="flex flex-wrap items-center gap-2.5 px-4 pt-4 pb-2.5">{toolbar}</div>}
      {children}
      {pager && <div className="border-t border-border px-5 py-3">{pager}</div>}
    </section>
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
