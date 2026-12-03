"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { Input } from "@workspace/ui/components/input";
import { Button } from "@workspace/ui/components/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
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
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { Loader2, Search, ArrowUpDown, FileText, Package } from "lucide-react";

interface StockHistoryDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  serviceId: string | null;
  serviceName: string;
  stockItemName?: string | null;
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
      return { key: "INVOICE", label: "Vente (Facture)", isEntry: false };
    case "CREDIT_NOTE_RESTOCK":
      return { key: "CREDIT_NOTE", label: "Retour (Avoir)", isEntry: true };
    case "ADJUSTMENT":
      return { key: "ADJUSTMENT", label: "Ajustement", isEntry: true };
    default:
      return { key: "OTHER", label: type ? type.replace(/_/g, " ") : "-", isEntry: false };
  }
}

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
  const [sortOrder, setSortOrder] = React.useState<"desc" | "asc">("desc");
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
    setSortOrder("desc");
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
    const q = debouncedSearch.trim().toLowerCase();
    return movements
      .filter((mov) => {
        const badge = getMovementBadge(mov.type);
        if (typeFilter !== "ALL" && badge.key !== typeFilter) return false;
        if (!q) return true;
        const notesMatch = (mov.notes || "").toLowerCase().includes(q);
        const refMatch = (mov.referenceDoc || "").toLowerCase().includes(q);
        const typeMatch = badge.label.toLowerCase().includes(q);
        const authorMatch = (mov.createdByName || "").toLowerCase().includes(q);
        return notesMatch || refMatch || typeMatch || authorMatch;
      })
      .sort((a, b) => {
        const tA = new Date(a.createdAt || 0).getTime();
        const tB = new Date(b.createdAt || 0).getTime();
        return sortOrder === "desc" ? tB - tA : tA - tB;
      });
  }, [movements, debouncedSearch, typeFilter, sortOrder]);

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
      <DialogContent className="bg-card border-border sm:max-w-[940px] w-[95vw] max-h-[85vh] flex flex-col overflow-hidden [&>button]:focus:ring-0 [&>button]:focus-visible:ring-1 [&>button]:focus:outline-none">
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

        {/* Barre d'outils de fouille : Recherche + Filtre par type + Tri chronologique */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-3 pb-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher dans les notes, références ou auteurs..."
              className="pl-9 h-9 text-xs bg-secondary/50 border-border"
            />
          </div>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="w-full sm:w-[190px] h-9 text-xs bg-secondary/50 border-border">
              <SelectValue placeholder="Tous les mouvements" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="ALL">Tous les mouvements</SelectItem>
              <SelectItem value="ENTRY">Entrée en stock</SelectItem>
              <SelectItem value="MANUAL_OUT">Sortie manuelle</SelectItem>
              <SelectItem value="INVOICE">Vente (Facture)</SelectItem>
              <SelectItem value="CREDIT_NOTE">Retour (Avoir)</SelectItem>
              <SelectItem value="ADJUSTMENT">Ajustement</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sortOrder} onValueChange={(v) => setSortOrder(v as "desc" | "asc")}>
            <SelectTrigger
              aria-label="Trier les mouvements"
              className="w-full sm:w-[195px] h-9 text-xs bg-secondary/50 border-border"
            >
              <div className="flex items-center gap-1.5 truncate">
                <ArrowUpDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                <SelectValue placeholder="Trier par..." />
              </div>
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="desc" className="text-xs font-medium">
                Plus récents d&apos;abord
              </SelectItem>
              <SelectItem value="asc" className="text-xs">
                Plus anciens d&apos;abord
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex-1 min-h-0 flex flex-col mt-1 rounded-lg border border-border overflow-hidden">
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
                : "Aucun mouvement ne correspond à vos critères de recherche."}
            </div>
          ) : (
            <Table className="text-xs">
              <TableHeader className="bg-slate-50 dark:bg-slate-900 sticky top-0 z-10">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[135px] whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    DATE &amp; HEURE
                  </TableHead>
                  <TableHead className="w-[120px] whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    TYPE
                  </TableHead>
                  <TableHead className="w-[70px] text-right whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    QTÉ
                  </TableHead>
                  <TableHead className="w-[75px] text-right whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    AVANT
                  </TableHead>
                  <TableHead className="w-[75px] text-right whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    APRÈS
                  </TableHead>
                  <TableHead className="w-[155px] whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    RÉF. DOCUMENT
                  </TableHead>
                  <TableHead className="w-[120px] whitespace-nowrap p-2.5 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    PAR
                  </TableHead>
                  <TableHead className="min-w-[200px] flex-1 p-2.5 pr-4 h-9 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 whitespace-nowrap">
                    NOTES / MOTIF
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {paginatedMovements.map((mov) => {
                  const { label: typeLabel, isEntry } = getMovementBadge(mov.type);
                  return (
                    <TableRow key={mov.id}>
                      <TableCell className="w-[135px] whitespace-nowrap p-2.5 font-mono text-xs text-muted-foreground tabular-nums">
                        {format(new Date(mov.createdAt), "dd/MM/yyyy à HH:mm", { locale: fr })}
                      </TableCell>
                      <TableCell className="w-[120px] whitespace-nowrap p-2.5">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium whitespace-nowrap ${
                            isEntry
                              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                              : "bg-destructive/10 text-destructive"
                          }`}
                        >
                          {typeLabel}
                        </span>
                      </TableCell>
                      <TableCell
                        className={`w-[70px] p-2.5 text-right font-mono font-bold tabular-nums whitespace-nowrap ${
                          isEntry ? "text-emerald-600 dark:text-emerald-400" : "text-destructive"
                        }`}
                      >
                        {isEntry ? "+" : "-"}
                        {mov.quantity}
                      </TableCell>
                      <TableCell className="w-[75px] p-2.5 text-right font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                        {mov.previousStock}
                      </TableCell>
                      <TableCell className="w-[75px] p-2.5 text-right font-mono font-bold text-foreground tabular-nums whitespace-nowrap">
                        {mov.newStock}
                      </TableCell>
                      <TableCell className="w-[155px] p-2.5 whitespace-nowrap">
                        {mov.referenceDoc ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-secondary text-foreground font-mono text-[11px]">
                            <FileText className="w-3 h-3 text-primary shrink-0" />
                            {mov.referenceDoc}
                          </span>
                        ) : (
                          <span className="text-muted-foreground/50">—</span>
                        )}
                      </TableCell>
                      <TableCell className="w-[120px] p-2.5 text-xs text-foreground/80 truncate max-w-[120px]" title={mov.createdByName || ""}>
                        {mov.createdByName || <span className="text-muted-foreground/50">—</span>}
                      </TableCell>
                      <TableCell className="min-w-[200px] flex-1 p-2.5 pr-4 text-xs text-slate-600 dark:text-slate-300 leading-snug break-words">
                        {mov.notes || <span className="text-muted-foreground/50">—</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </div>

        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          onPageChange={setCurrentPage}
        />
      </DialogContent>
    </Dialog>
  );
}
