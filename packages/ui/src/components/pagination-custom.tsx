import * as React from "react"
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { cn } from "@workspace/ui/lib/utils"

interface PaginationProps {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
  className?: string
  /** Nombre d'éléments de la liste après filtres : affiché avant la page (« 229 factures »). */
  totalItems?: number
  /** Nom des éléments, au singulier puis au pluriel : ["facture", "factures"]. */
  itemLabel?: readonly [singular: string, plural: string]
}

export function Pagination({ currentPage, totalPages, onPageChange, className, totalItems, itemLabel }: PaginationProps) {
  const safeTotalPages = Math.max(1, totalPages || 1)
  const safeCurrentPage = Math.min(Math.max(1, currentPage || 1), safeTotalPages)

  return (
    <nav aria-label="Pagination" className={cn("flex w-full items-center justify-between gap-3", className)}>
      {/* Sur un téléphone, le nombre et la page passent l'un sous l'autre ; aller au bout de la liste demande plus de place. */}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {typeof totalItems === "number" && itemLabel && (
          <span className="font-semibold whitespace-nowrap text-foreground">{`${totalItems.toLocaleString("fr-FR")} ${totalItems > 1 ? itemLabel[1] : itemLabel[0]}`}</span>
        )}
        <span className="whitespace-nowrap">{`Page ${safeCurrentPage} sur ${safeTotalPages}`}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <Button
          variant="outline"
          size="icon-sm"
          className="max-sm:hidden"
          aria-label="Première page"
          title="Première page"
          onClick={() => onPageChange(1)}
          disabled={safeCurrentPage <= 1}
        >
          <ChevronsLeft />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Page précédente"
          title="Page précédente"
          onClick={() => onPageChange(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1}
        >
          <ChevronLeft />
        </Button>
        <div aria-hidden="true" className="flex h-9 min-w-9 items-center justify-center rounded-md bg-primary-light px-2 text-sm font-bold text-primary tabular-nums">
          {safeCurrentPage}
        </div>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Page suivante"
          title="Page suivante"
          onClick={() => onPageChange(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= safeTotalPages}
        >
          <ChevronRight />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          className="max-sm:hidden"
          aria-label="Dernière page"
          title="Dernière page"
          onClick={() => onPageChange(safeTotalPages)}
          disabled={safeCurrentPage >= safeTotalPages}
        >
          <ChevronsRight />
        </Button>
      </div>
    </nav>
  )
}
