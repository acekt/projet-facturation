"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { FilterSelect, ListToolbar } from "@/components/features/common/ListPanel";
import { SortSelect, type UniversalSortOption } from "@/components/features/common/SortSelect";
import { getStockMovements } from "@/app/actions/stock.actions";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/table";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { formatTimestamp, parseTimestamp } from "@/lib/utils/date-time";
import { StatusBadge } from "@workspace/ui/components/status-badge";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { matchesSearch } from "@/lib/utils/text";
import { Loader2, FileText, Package } from "lucide-react";

interface StockHistoryDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  serviceId: string | null;
  serviceName: string;
  stockItemName?: string | null;
}

/** Sens réel du mouvement : un ajustement peut augmenter ou réduire le stock. */
function isStockIncrease(mov: { previousStock?: number | null; newStock?: number | null }, fallback: boolean): boolean {
  const before = Number(mov.previousStock);
  const after = Number(mov.newStock);
  if (mov.previousStock == null || mov.newStock == null || Number.isNaN(before) || Number.isNaN(after) || before === after) return fallback;
  return after > before;
}

function getMovementBadge(type: string) {
  const norm = (type || "").toUpperCase().replace(/\s+/g, "_");
  switch (norm) {
    case "IN":
    case "INVENTORY_IN":
    case "INITIAL":
      return { key: "ENTRY", label: "Entrée en stock", isEntry: true };
    case "OUT":
    case "INVENTORY_OUT":
      return { key: "MANUAL_OUT", label: "Sortie manuelle", isEntry: false };
    case "INVOICE_DEDUCTION":
      return { key: "INVOICE", label: "Vente (facture)", isEntry: false };
    case "CREDIT_NOTE_RESTOCK":
      return { key: "CREDIT_NOTE", label: "Retour (avoir)", isEntry: true };
    case "ADJUSTMENT":
      return { key: "ADJUSTMENT", label: "Ajustement", isEntry: true };
    default:
      return { key: "OTHER", label: type ? type.replace(/_/g, " ") : "-", isEntry: false };
  }
}

const MOVEMENT_FILTERS: ReadonlyArray<readonly [string, string]> = [
  ["ENTRY", "Entrée en stock"],
  ["MANUAL_OUT", "Sortie manuelle"],
  ["INVOICE", "Vente (facture)"],
  ["CREDIT_NOTE", "Retour (avoir)"],
  ["ADJUSTMENT", "Ajustement"],
];

export function StockHistoryDialog({
  isOpen,
  onOpenChange,
  serviceId,
  serviceName,
  stockItemName,
}: StockHistoryDialogProps) {
  const [movements, setMovements] = React.useState<any[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [sortOrder, setSortOrder] = React.useState<UniversalSortOption>("recent");
  const [currentPage, setCurrentPage] = React.useState(1);
  const itemsPerPage = 6;

  // L'historique affiché est TOUJOURS celui de l'article demandé :
  //  - la liste du précédent article est vidée dès l'ouverture ;
  //  - une réponse arrivée après un changement d'article (ou une fermeture) est ignorée ;
  //  - un échec affiche un message, jamais l'historique d'un autre article ;
  //  - par sécurité, tout mouvement portant un autre article est écarté.
  React.useEffect(() => {
    if (!isOpen || !serviceId) return;
    let current = true;
    setMovements([]);
    setLoadError(null);
    setLoading(true);
    setSearchQuery("");
    setTypeFilter("ALL");
    setSortOrder("recent");
    setCurrentPage(1);
    getStockMovements(serviceId)
      .then((res) => {
        if (!current) return;
        if (res.success && Array.isArray(res.data)) {
          setMovements(
            res.data.filter((mov) => {
              const owner = (mov as { serviceId?: string } | null)?.serviceId;
              return !owner || owner === serviceId;
            })
          );
        } else {
          setLoadError("Impossible de charger l'historique de cet article.");
        }
      })
      .catch(() => {
        if (current) setLoadError("Impossible de charger l'historique de cet article.");
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [isOpen, serviceId]);

  const filteredAndSortedMovements = React.useMemo(() => {
    return movements
      .filter((mov) => {
        const badge = getMovementBadge(mov.type);
        if (typeFilter !== "ALL" && badge.key !== typeFilter) return false;
        return matchesSearch(debouncedSearch, mov.notes, mov.referenceDoc, badge.label, mov.createdByName);
      })
      .sort((a, b) => {
        const tA = parseTimestamp(a.createdAt)?.getTime() ?? 0;
        const tB = parseTimestamp(b.createdAt)?.getTime() ?? 0;
        return sortOrder === "oldest" ? tA - tB : tB - tA;
      });
  }, [movements, debouncedSearch, typeFilter, sortOrder]);

  const typeOptions = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const mov of movements) {
      const { key } = getMovementBadge(mov.type);
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return [
      { value: "ALL", label: "Tous les mouvements", count: movements.length },
      ...MOVEMENT_FILTERS.map(([value, label]) => ({ value, label, count: counts.get(value) ?? 0 })),
    ];
  }, [movements]);

  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, typeFilter, sortOrder]);

  const totalPages = Math.ceil(filteredAndSortedMovements.length / itemsPerPage) || 1;
  const paginatedMovements = React.useMemo(() => {
    return filteredAndSortedMovements.slice(
      (currentPage - 1) * itemsPerPage,
      currentPage * itemsPerPage
    );
  }, [filteredAndSortedMovements, currentPage]);

  const primaryTitle = stockItemName?.trim() || serviceName;

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-border sm:max-w-[940px] w-[95vw] max-h-[88vh] flex flex-col overflow-hidden">
        <DialogHeader className="pb-2 border-b border-border/60">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
              <Package className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-foreground text-base font-bold">
                Historique des mouvements — {primaryTitle}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Service lié : <span className="font-medium text-foreground/80">{serviceName}</span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <ListToolbar
          searchPlaceholder="Rechercher (motif, document, auteur)..."
          searchValue={searchQuery}
          onSearchChange={setSearchQuery}
          isFiltered={searchQuery !== "" || typeFilter !== "ALL"}
          onReset={() => {
            setSearchQuery("");
            setTypeFilter("ALL");
          }}
        >
          <FilterSelect
            label="Filtrer par type de mouvement"
            value={typeFilter}
            onValueChange={setTypeFilter}
            options={typeOptions}
            className="w-[215px]"
          />
          <SortSelect
            value={sortOrder}
            onValueChange={setSortOrder}
            options={["recent", "oldest"]}
          />
        </ListToolbar>

        <div className="flex-1 min-h-0 flex flex-col rounded-lg border border-border overflow-hidden">
          {loading ? (
            <div className="flex items-center justify-center p-10">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
            </div>
          ) : loadError ? (
            <div className="text-center p-10 text-destructive text-sm" role="alert">
              {loadError}
            </div>
          ) : filteredAndSortedMovements.length === 0 ? (
            <div className="text-center p-10 text-muted-foreground text-sm">
              {movements.length === 0
                ? "Aucun mouvement enregistré pour cet article."
                : "Aucun mouvement ne correspond à la recherche ou aux filtres."}
            </div>
          ) : (
            <Table className="text-xs">
              <TableHeader className="bg-muted sticky top-0 z-10">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="px-2.5 w-[125px]">
                    Date et heure
                  </TableHead>
                  <TableHead className="px-2.5 w-[115px]">
                    Type
                  </TableHead>
                  <TableHead className="px-2.5 w-[70px] text-right">
                    Quantité
                  </TableHead>
                  <TableHead className="px-2.5 w-[60px] text-right">
                    Avant
                  </TableHead>
                  <TableHead className="px-2.5 w-[60px] text-right">
                    Après
                  </TableHead>
                  <TableHead className="px-2.5 w-[145px]">
                    Document
                  </TableHead>
                  <TableHead className="px-2.5 w-[110px]">
                    Auteur
                  </TableHead>
                  <TableHead className="px-2.5 min-w-[200px] flex-1">
                    Motif
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedMovements.map((mov) => {
                  const badge = getMovementBadge(mov.type);
                  const typeLabel = badge.label;
                  const isEntry = isStockIncrease(mov, badge.isEntry);
                  return (
                    <TableRow key={mov.id}>
                      <TableCell className="w-[125px] whitespace-nowrap px-2.5 py-2.5 text-xs text-muted-foreground tabular-nums">
                        {formatTimestamp(mov.createdAt)}
                      </TableCell>
                      <TableCell className="w-[115px] whitespace-nowrap px-2.5 py-2.5">
                        <StatusBadge variant={isEntry ? "success" : "danger"} label={typeLabel} />
                      </TableCell>
                      <TableCell
                        className={`w-[70px] px-2.5 py-2.5 text-right font-bold tabular-nums whitespace-nowrap ${
                          isEntry ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {isEntry ? "+" : "−"}
                        {Math.abs(Number(mov.quantity) || 0).toLocaleString("fr-FR")}
                      </TableCell>
                      <TableCell className="w-[60px] px-2.5 py-2.5 text-right text-muted-foreground tabular-nums whitespace-nowrap">
                        {Number(mov.previousStock).toLocaleString("fr-FR")}
                      </TableCell>
                      <TableCell className="w-[60px] px-2.5 py-2.5 text-right font-bold text-foreground tabular-nums whitespace-nowrap">
                        {Number(mov.newStock).toLocaleString("fr-FR")}
                      </TableCell>
                      <TableCell className="w-[145px] px-2.5 py-2.5 whitespace-nowrap">
                        {mov.referenceDoc ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary text-foreground font-mono text-[11px]">
                            <FileText className="w-3 h-3 text-primary shrink-0" />
                            {displayDocumentNumber(mov.referenceDoc)}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </TableCell>
                      <TableCell className="w-[110px] px-2.5 py-2.5 text-xs text-foreground/80 truncate max-w-[110px]" title={mov.createdByName || ""}>
                        {mov.createdByName || <span className="text-muted-foreground/50">—</span>}
                      </TableCell>
                      <TableCell className="min-w-[200px] flex-1 px-2.5 py-2.5 text-xs text-slate-600 dark:text-slate-300 leading-snug break-words">
                        {mov.notes || <span className="text-muted-foreground/50">—</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        {filteredAndSortedMovements.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={filteredAndSortedMovements.length}
            itemLabel={["mouvement", "mouvements"]}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
