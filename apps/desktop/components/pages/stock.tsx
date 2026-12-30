"use client"

import * as React from "react"
import { ArrowDownWideNarrow, ArrowLeftRight, Boxes, ClipboardList, Download, PackagePlus } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { Button } from "@workspace/ui/components/button"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { useStore } from "@/lib/store"
import { PageHeader } from "@/components/features/common/PageHeader"
import { PageLoading } from "@/components/features/common/PageLoading"
import { FilterSelect, ListEmptyState } from "@/components/features/common/ListPanel"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useShowMore } from "@/lib/hooks/useShowMore"
import { Permissions } from "@/lib/permissions"
import { stockHeadline } from "@/lib/utils/list-headlines"
import { getStockItemName, getStockLevel, getStockQuantity, getStockValue, type StockLevel } from "@/lib/utils/stock-item"
import { compareText, matchesSearch } from "@/lib/utils/text"
import { RecentMovements } from "./stock/RecentMovements"
import { StockCard } from "./stock/StockCard"
import { StockCountDialog } from "./stock/StockCountDialog"
import { StockHistoryDialog } from "./stock/StockHistoryDialog"
import { StockMovementDialog, type MovementRequest } from "./stock/StockMovementDialog"
import type { StockItem } from "./stock/stock-movements"

type StockFilter = "all" | StockLevel
type StockSortOption = "urgency" | "alpha_asc" | "quantity_asc" | "quantity_desc" | "value_desc"

const SORT_OPTIONS: Array<{ value: StockSortOption; label: string }> = [
  { value: "urgency", label: "À réapprovisionner d'abord" },
  { value: "alpha_asc", label: "De A à Z" },
  { value: "quantity_asc", label: "Quantité croissante" },
  { value: "quantity_desc", label: "Quantité décroissante" },
  { value: "value_desc", label: "Valeur décroissante" },
]

const FILTERS: ReadonlyArray<{ value: StockFilter; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "in_stock", label: "En stock" },
  { value: "low_stock", label: "Stock faible" },
  { value: "out_of_stock", label: "En rupture" },
]

const URGENCY: Record<StockLevel, number> = { out_of_stock: 0, low_stock: 1, in_stock: 2 }
const CARDS_STEP = 24

export function StockPage() {
  const { user, stockCatalog, isFetchingStock, isDataLoaded, refreshStockData } = useStore(
    useShallow((state) => ({
      user: state.user,
      stockCatalog: state.stockCatalog,
      isFetchingStock: state.isFetchingStock,
      isDataLoaded: state.isDataLoaded,
      refreshStockData: state.refreshStockData,
    }))
  )
  const catalog = stockCatalog as StockItem[]
  // Entrées et sorties manuelles : administrateur et opérateur (même règle que le serveur, ADR-0090 amendement 1).
  const canRecord = Permissions.recordStockMovement(user?.role)

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [filter, setFilter] = React.useState<StockFilter>("all")
  const [sortBy, setSortBy] = React.useState<StockSortOption>("urgency")
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [isCountOpen, setIsCountOpen] = React.useState(false)
  const [movement, setMovement] = React.useState<MovementRequest | null>(null)
  // L'article reste en mémoire pendant la fermeture animée : le titre de la fenêtre ne devient pas vide.
  const [historyItem, setHistoryItem] = React.useState<StockItem | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false)
  /** Change après chaque mouvement enregistré ici : la colonne de droite se relit. */
  const [movementsVersion, setMovementsVersion] = React.useState(0)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setFilter("all")
  }, [])

  useCommandFilter("stock", {
    setSearchQuery,
    setStatusFilter: (status) => {
      if (FILTERS.some((option) => option.value === status)) setFilter(status as StockFilter)
    },
    resetFilters,
  })

  React.useEffect(() => {
    void refreshStockData(false)
  }, [refreshStockData])

  const onRecorded = React.useCallback(() => {
    void refreshStockData(true)
    setMovementsVersion((version) => version + 1)
  }, [refreshStockData])

  const { counts, totalValue } = React.useMemo(() => {
    const byLevel: Record<StockFilter, number> = { all: catalog.length, in_stock: 0, low_stock: 0, out_of_stock: 0 }
    let value = 0
    for (const item of catalog) {
      byLevel[getStockLevel(item)] += 1
      value += getStockValue(item)
    }
    return { counts: byLevel, totalValue: value }
  }, [catalog])

  const filteredCatalog = React.useMemo(() => {
    return catalog
      .filter((item) => (filter === "all" || getStockLevel(item) === filter) && matchesSearch(debouncedSearch, getStockItemName(item), item.name, item.category))
      .sort((a, b) => {
        const byName = compareText(getStockItemName(a), getStockItemName(b))
        if (sortBy === "urgency") return URGENCY[getStockLevel(a)] - URGENCY[getStockLevel(b)] || byName
        if (sortBy === "quantity_asc") return getStockQuantity(a) - getStockQuantity(b) || byName
        if (sortBy === "quantity_desc") return getStockQuantity(b) - getStockQuantity(a) || byName
        if (sortBy === "value_desc") return getStockValue(b) - getStockValue(a) || byName
        return byName
      })
  }, [catalog, debouncedSearch, filter, sortBy])

  const resetKey = [debouncedSearch, filter, sortBy].join("|")
  const { visible, remaining, showMore } = useShowMore(filteredCatalog, CARDS_STEP, resetKey)
  const scrollRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    scrollRef.current?.scrollTo?.({ top: 0 })
  }, [resetKey])

  const isFiltered = searchQuery.trim() !== "" || filter !== "all"
  if (catalog.length === 0 && (isFetchingStock || !isDataLoaded)) return <PageLoading label="Chargement du stock…" />

  const openHistory = (item: StockItem | null) => {
    setHistoryItem(item)
    setIsHistoryOpen(true)
  }

  return (
    <div className="@container/stock flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Gestion de stock"
        illustration="carton"
        description={stockHeadline({ total: counts.all, low: counts.low_stock, out: counts.out_of_stock })}
        actions={
          <>
            <Button variant="outline" className="@min-[860px]/stock:hidden" onClick={() => openHistory(null)}>
              <ArrowLeftRight /> Mouvements
            </Button>
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
              <Download /> Exporter
            </Button>
            {canRecord && catalog.length > 0 && (
              <>
                <Button variant="outline" onClick={() => setIsCountOpen(true)}>
                  <ClipboardList /> Inventaire
                </Button>
                <Button onClick={() => setMovement({})}>
                  <PackagePlus /> Entrée de stock
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="flex min-h-0 flex-1 gap-5">
        <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3.5">
          {catalog.length > 0 && (
            <div className="@container/outils flex shrink-0 flex-wrap items-center gap-x-1.5 gap-y-2.5">
              <SearchBar
                placeholder="Rechercher"
                value={searchQuery}
                onChange={setSearchQuery}
                className="min-w-0 flex-1 basis-47.5 @max-[589px]/outils:basis-full [&_input]:bg-card [&_input]:shadow-sm"
              />
              <SegmentedControl
                label="État du stock"
                value={filter}
                onChange={setFilter}
                className="[&>button]:px-2.5"
                options={FILTERS.map(({ value, label }) => ({
                  value,
                  label: (
                    <>
                      {label} <span className="font-medium text-muted-foreground tabular-nums">{counts[value].toLocaleString("fr-FR")}</span>
                    </>
                  ),
                }))}
              />
              <FilterSelect
                label="Trier les articles"
                icon={ArrowDownWideNarrow}
                value={sortBy}
                onValueChange={(value) => setSortBy(value as StockSortOption)}
                options={SORT_OPTIONS}
                className="px-2 [&_[data-slot=select-value]]:sr-only"
              />
            </div>
          )}

          {filteredCatalog.length === 0 ? (
            <div className="panel flex-1 overflow-y-auto">
              <ListEmptyState
                icon={Boxes}
                illustration="carton"
                title="Aucun article"
                isFiltered={isFiltered}
                description="Activez le suivi de stock sur un service (page Services) pour suivre ses quantités ici."
                onReset={resetFilters}
              />
            </div>
          ) : (
            // La zone défilante va jusqu'au bas de la fenêtre, et ses marges laissent la place à l'ombre des cartes.
            <div ref={scrollRef} className="-mx-3 -mb-6 min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pt-0.5 pb-8">
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,--spacing(72.5)),1fr))] gap-4">
                {visible.map((item) => (
                  <StockCard
                    key={item.id}
                    item={item}
                    canRecord={canRecord}
                    onOpenHistory={openHistory}
                    onAddStock={(target) => setMovement({ itemId: target.id })}
                    onRecorded={onRecorded}
                  />
                ))}
              </div>
              {remaining > 0 && (
                <div className="flex justify-center pt-5">
                  <Button variant="white" onClick={showMore}>
                    Afficher {Math.min(remaining, CARDS_STEP)} article{Math.min(remaining, CARDS_STEP) > 1 ? "s" : ""} de plus
                  </Button>
                </div>
              )}
            </div>
          )}
        </div>
        <RecentMovements
          version={movementsVersion}
          totalValue={totalValue}
          onOpenAll={() => openHistory(null)}
          className="hidden w-86 shrink-0 self-start @min-[860px]/stock:flex"
        />
      </div>

      <StockMovementDialog request={movement} onOpenChange={(open) => !open && setMovement(null)} items={catalog} onRecorded={onRecorded} />
      <StockCountDialog open={isCountOpen} onOpenChange={setIsCountOpen} items={catalog} onRecorded={onRecorded} />
      <StockHistoryDialog
        isOpen={isHistoryOpen}
        onOpenChange={setIsHistoryOpen}
        serviceId={historyItem?.id ?? null}
        serviceName={historyItem?.name ?? ""}
        stockItemName={historyItem ? getStockItemName(historyItem) : ""}
      />
      <DataExportModal open={isExportModalOpen} onOpenChange={setIsExportModalOpen} defaultScope="stock" initialEntity="stock" />
    </div>
  )
}
