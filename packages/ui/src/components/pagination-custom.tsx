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
    <nav aria-label="Pagination" className={cn("flex items-center justify-between w-full", className)}>
      <div className="flex flex-1 items-center gap-2 text-xs text-muted-foreground font-medium tabular-nums" aria-live="polite">
        {typeof totalItems === "number" && itemLabel && (
          <>
            <span className="text-foreground">{`${totalItems.toLocaleString("fr-FR")} ${totalItems > 1 ? itemLabel[1] : itemLabel[0]}`}</span>
            <span aria-hidden="true">·</span>
          </>
        )}
        <span>{`Page ${safeCurrentPage} sur ${safeTotalPages}`}</span>
      </div>
      <div className="flex items-center space-x-2">
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-lg cursor-pointer"
          aria-label="Première page"
          title="Première page"
          onClick={() => onPageChange(1)}
          disabled={safeCurrentPage <= 1}
        >
          <ChevronsLeft className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-lg cursor-pointer"
          aria-label="Page précédente"
          title="Page précédente"
          onClick={() => onPageChange(safeCurrentPage - 1)}
          disabled={safeCurrentPage <= 1}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <div aria-hidden="true" className="flex items-center justify-center min-w-[32px] h-8 px-1.5 tabular-nums bg-primary/10 text-primary rounded-lg text-xs font-bold">
          {safeCurrentPage}
        </div>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-lg cursor-pointer"
          aria-label="Page suivante"
          title="Page suivante"
          onClick={() => onPageChange(safeCurrentPage + 1)}
          disabled={safeCurrentPage >= safeTotalPages}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8 rounded-lg cursor-pointer"
          aria-label="Dernière page"
          title="Dernière page"
          onClick={() => onPageChange(safeTotalPages)}
          disabled={safeCurrentPage >= safeTotalPages}
        >
          <ChevronsRight className="h-4 w-4" />
        </Button>
      </div>
    </nav>
  )
}
