"use client";

import * as React from "react";
import { ArrowLeftRight, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@workspace/ui/components/dialog";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { Pagination } from "@workspace/ui/components/pagination-custom";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { getRecentStockMovements, getStockMovements } from "@/app/actions/stock.actions";
import { FilterSelect, ListToolbar } from "@/components/features/common/ListPanel";
import { SortSelect, type UniversalSortOption } from "@/components/features/common/SortSelect";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { formatTimestamp, parseTimestamp } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { getStockItemName } from "@/lib/utils/stock-item";
import { matchesSearch } from "@/lib/utils/text";
import { MOVEMENT_FILTERS, describeMovement, type StockMovementRow } from "./stock-movements";

interface StockHistoryDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  /** `null` : tous les articles confondus. */
  serviceId: string | null;
  serviceName: string;
  stockItemName?: string | null;
}

const ROWS_PER_PAGE = 6;
/** Tous articles confondus : les plus récents. L'historique complet d'un article s'ouvre depuis sa carte. */
const ALL_LIMIT = 500;

const dash = <span className="text-muted-foreground">—</span>;

/** Historique des mouvements d'un article, ou des derniers mouvements de tous les articles. */
export function StockHistoryDialog({ isOpen, onOpenChange, serviceId, serviceName, stockItemName }: StockHistoryDialogProps) {
  const [movements, setMovements] = React.useState<StockMovementRow[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [searchQuery, setSearchQuery] = React.useState("");
  const debouncedSearch = useDebouncedValue(searchQuery, 200);
  const [typeFilter, setTypeFilter] = React.useState<string>("ALL");
  const [sortOrder, setSortOrder] = React.useState<UniversalSortOption>("recent");
  const [currentPage, setCurrentPage] = React.useState(1);

  // L'historique affiché est TOUJOURS celui de l'article demandé :
  //  - la liste du précédent article est vidée dès l'ouverture ;
  //  - une réponse arrivée après un changement d'article (ou une fermeture) est ignorée ;
  //  - un échec affiche un message, jamais l'historique d'un autre article ;
  //  - par sécurité, tout mouvement portant un autre article est écarté.
  React.useEffect(() => {
    if (!isOpen) return;
    let current = true;
    const failure = serviceId ? "Impossible de charger l'historique de cet article." : "Impossible de charger les mouvements de stock.";
    setMovements([]);
    setLoadError(null);
    setLoading(true);
    setSearchQuery("");
    setTypeFilter("ALL");
    setSortOrder("recent");
    setCurrentPage(1);
    (serviceId ? getStockMovements(serviceId) : getRecentStockMovements(ALL_LIMIT))
      .then((res) => {
        if (!current) return;
        if (res.success && Array.isArray(res.data)) {
          setMovements((res.data as StockMovementRow[]).filter((mov) => !serviceId || !mov.serviceId || mov.serviceId === serviceId));
        } else {
          setLoadError(failure);
        }
      })
      .catch(() => {
        if (current) setLoadError(failure);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [isOpen, serviceId]);

  const showsItem = serviceId === null;
  const rows = React.useMemo(
    () => movements.map((mov) => ({ mov, look: describeMovement(mov), item: getStockItemName({ name: mov.serviceName, stockItemName: mov.stockItemName }) })),
    [movements]
  );

  const filtered = React.useMemo(() => {
    const time = (value: string) => parseTimestamp(value)?.getTime() ?? 0;
    return rows
      .filter(
        ({ mov, look, item }) =>
          (typeFilter === "ALL" || look.key === typeFilter) &&
          matchesSearch(debouncedSearch, mov.notes, mov.referenceDoc, look.label, mov.createdByName, showsItem ? item : null)
      )
      .sort((a, b) => (sortOrder === "oldest" ? time(a.mov.createdAt) - time(b.mov.createdAt) : time(b.mov.createdAt) - time(a.mov.createdAt)));
  }, [rows, debouncedSearch, typeFilter, sortOrder, showsItem]);

  const typeOptions = React.useMemo(
    () => [
      { value: "ALL", label: "Tous les types", count: rows.length },
      ...MOVEMENT_FILTERS.map((option) => ({ ...option, count: rows.filter(({ look }) => look.key === option.value).length })),
    ],
    [rows]
  );

  React.useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, typeFilter, sortOrder]);

  const totalPages = Math.ceil(filtered.length / ROWS_PER_PAGE) || 1;
  const visible = filtered.slice((currentPage - 1) * ROWS_PER_PAGE, currentPage * ROWS_PER_PAGE);
  const number = (value: number | null | undefined) => (value == null || Number.isNaN(Number(value)) ? "—" : Number(value).toLocaleString("fr-FR"));

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[88vh] w-[95vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[940px]">
        <div className="flex shrink-0 items-center gap-4 pt-5 pr-16 pb-4 pl-6">
          <IconBubble icon={ArrowLeftRight} className="size-12 [&_svg]:size-[22px]" />
          <div className="min-w-0">
            <DialogTitle>Mouvements de stock</DialogTitle>
            <DialogDescription className="truncate pt-0.5">
              {showsItem ? "Tous les articles, du plus récent au plus ancien" : stockItemName?.trim() || serviceName}
            </DialogDescription>
          </div>
        </div>

        <div className="@container/outils shrink-0 px-6 pb-3">
          <ListToolbar
            searchPlaceholder={showsItem ? "Article, motif, document, auteur…" : "Motif, document, auteur…"}
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={searchQuery !== "" || typeFilter !== "ALL"}
            onReset={() => {
              setSearchQuery("");
              setTypeFilter("ALL");
            }}
          >
            <FilterSelect label="Filtrer par type de mouvement" value={typeFilter} onValueChange={setTypeFilter} options={typeOptions} />
            <SortSelect value={sortOrder} onValueChange={setSortOrder} options={["recent", "oldest"]} />
          </ListToolbar>
        </div>

        <div className="flex min-h-[180px] flex-1 flex-col overflow-auto px-6">
          {loading ? (
            <div role="status" className="flex flex-1 items-center justify-center p-10 text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-6 animate-spin text-primary motion-reduce:animate-none" />
              <span className="sr-only">Lecture des mouvements…</span>
            </div>
          ) : loadError ? (
            <p className="p-10 text-center text-sm text-destructive" role="alert">{loadError}</p>
          ) : filtered.length === 0 ? (
            <p className="p-10 text-center text-sm text-pretty text-muted-foreground">
              {movements.length > 0
                ? "Aucun mouvement ne correspond à la recherche ou aux filtres."
                : showsItem
                  ? "Aucun mouvement enregistré pour le moment."
                  : "Aucun mouvement enregistré pour cet article."}
            </p>
          ) : (
            <Table className="[&_td]:py-2.5 [&_td]:align-middle [&_td,&_th]:px-2.5 [&_td:first-child,&_th:first-child]:pl-0 [&_td:last-child,&_th:last-child]:pr-0">
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow className="hover:bg-transparent">
                  <TableHead>Date et heure</TableHead>
                  {showsItem && <TableHead className="min-w-[170px]">Article</TableHead>}
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Quantité</TableHead>
                  {!showsItem && <TableHead className="text-right">Avant</TableHead>}
                  <TableHead className="text-right">Après</TableHead>
                  <TableHead>Document</TableHead>
                  <TableHead>Auteur</TableHead>
                  {!showsItem && <TableHead className="min-w-[200px]">Motif</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map(({ mov, look, item }) => (
                  <TableRow key={mov.id}>
                    <TableCell className="whitespace-nowrap text-muted-foreground tabular-nums">{formatTimestamp(mov.createdAt)}</TableCell>
                    {showsItem && (
                      <TableCell className="max-w-[190px]">
                        <span className="block truncate font-semibold" title={item}>{item}</span>
                        {mov.notes && <span className="block truncate text-xs text-muted-foreground" title={mov.notes}>{mov.notes}</span>}
                      </TableCell>
                    )}
                    <TableCell>
                      <StatusPill tone={look.tone} icon={look.icon}>{look.label}</StatusPill>
                    </TableCell>
                    <TableCell className={cn("text-right text-[15px] font-bold whitespace-nowrap tabular-nums", look.isEntry && "text-turquoise-ink")}>{look.signed}</TableCell>
                    {!showsItem && <TableCell className="text-right text-muted-foreground tabular-nums">{number(mov.previousStock)}</TableCell>}
                    <TableCell className="text-right font-semibold tabular-nums">{number(mov.newStock)}</TableCell>
                    <TableCell className="font-medium whitespace-nowrap tabular-nums">{mov.referenceDoc ? displayDocumentNumber(mov.referenceDoc) : dash}</TableCell>
                    <TableCell className="max-w-[130px] truncate" title={mov.createdByName || undefined}>{mov.createdByName || dash}</TableCell>
                    {!showsItem && <TableCell className="min-w-[200px] break-words text-muted-foreground">{mov.notes || dash}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </div>

        <div className="shrink-0 border-t border-border bg-surface-sunken px-6 py-3">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
            onPageChange={setCurrentPage}
            totalItems={filtered.length}
            itemLabel={["mouvement", "mouvements"]}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
