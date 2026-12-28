"use client"

import * as React from "react"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  Boxes,
  DownloadCloud,
  History,
  Package,
  PackageX,
  Wallet,
} from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { useStore } from "@/lib/store"
import { PageHeader } from "@/components/features/common/PageHeader"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { StatTile } from "@/components/features/common/StatTile"
import { Button } from "@workspace/ui/components/button"
import { StatusBadge } from "@workspace/ui/components/status-badge"
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  TruncatedTextCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table"
import { formatCurrency } from "@/lib/utils"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useCommandFilter } from "@/lib/command-navigation"
import { StockMovementDialog } from "./stock/StockMovementDialog"
import { StockHistoryDialog } from "./stock/StockHistoryDialog"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { Permissions } from "@/lib/permissions"
import { compareText, matchesSearch } from "@/lib/utils/text"
import {
  getStockItemName,
  getStockLevel,
  getStockQuantity,
  getStockThreshold,
  getStockValue,
  type StockItemLike,
  type StockLevel,
  formatStockQuantity,
} from "@/lib/utils/stock-item"

type StockItem = StockItemLike & { id: string; name: string; category?: string | null; unit?: string | null }
type StockFilter = "all" | StockLevel
type StockSortOption = "alpha_asc" | "quantity_asc" | "quantity_desc" | "value_desc"

const SORT_OPTIONS: Array<{ value: StockSortOption; label: string }> = [
  { value: "alpha_asc", label: "Alphabétique (A-Z)" },
  { value: "quantity_asc", label: "Quantité croissante" },
  { value: "quantity_desc", label: "Quantité décroissante" },
  { value: "value_desc", label: "Valeur décroissante" },
]

const STOCK_FILTERS: readonly StockFilter[] = ["all", "in_stock", "low_stock", "out_of_stock"]
const ITEMS_PER_PAGE = 9

interface MovementRequest {
  item: StockItem
  type: "INVENTORY_IN" | "INVENTORY_OUT"
}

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
  const canRecordMovements = Permissions.recordStockMovement(user?.role)

  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [filter, setFilter] = React.useState<StockFilter>("all")
  const [sortBy, setSortBy] = React.useState<StockSortOption>("alpha_asc")
  const [currentPage, setCurrentPage] = React.useState(1)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  // L'article reste en mémoire pendant la fermeture animée : le titre de la fenêtre ne devient pas vide.
  const [movement, setMovement] = React.useState<MovementRequest | null>(null)
  const [isMovementOpen, setIsMovementOpen] = React.useState(false)
  const [historyItem, setHistoryItem] = React.useState<StockItem | null>(null)
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setFilter("all")
    setCurrentPage(1)
  }, [])

  useCommandFilter("stock", {
    setSearchQuery,
    setStatusFilter: (status) => {
      if ((STOCK_FILTERS as readonly string[]).includes(status)) setFilter(status as StockFilter)
    },
    resetFilters,
  })

  React.useEffect(() => {
    void refreshStockData(false)
  }, [refreshStockData])

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  const { counts, totalValue } = React.useMemo(() => {
    const byLevel: Record<StockLevel, number> = { in_stock: 0, low_stock: 0, out_of_stock: 0 }
    let value = 0
    for (const item of catalog) {
      byLevel[getStockLevel(item)] += 1
      value += getStockValue(item)
    }
    return { counts: byLevel, totalValue: value }
  }, [catalog])

  const filteredCatalog = React.useMemo(() => {
    return catalog
      .filter((item) => {
        if (filter !== "all" && getStockLevel(item) !== filter) return false
        return matchesSearch(debouncedSearch, getStockItemName(item), item.name, item.category)
      })
      .sort((a, b) => {
        const byName = compareText(getStockItemName(a), getStockItemName(b))
        if (sortBy === "quantity_asc") return getStockQuantity(a) - getStockQuantity(b) || byName
        if (sortBy === "quantity_desc") return getStockQuantity(b) - getStockQuantity(a) || byName
        if (sortBy === "value_desc") return getStockValue(b) - getStockValue(a) || byName
        return byName
      })
  }, [catalog, debouncedSearch, filter, sortBy])

  const totalPages = Math.ceil(filteredCatalog.length / ITEMS_PER_PAGE) || 1
  const safePage = Math.min(currentPage, totalPages)
  const paginatedCatalog = filteredCatalog.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)
  const isFiltered = searchQuery.trim() !== "" || filter !== "all"
  const isLoading = catalog.length === 0 && (isFetchingStock || !isDataLoaded)

  const openMovement = (item: StockItem, type: MovementRequest["type"]) => {
    setMovement({ item, type })
    setIsMovementOpen(true)
  }
  // La fenêtre suit la liste : une vente faite entre-temps met à jour la quantité disponible affichée.
  const movementItem = movement ? catalog.find((item) => item.id === movement.item.id) ?? movement.item : null

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Gestion de stock"
          description="Suivez les quantités de vos articles et enregistrez les entrées et les sorties"
          actions={
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)} className="gap-2 hidden sm:flex cursor-pointer">
              <DownloadCloud className="w-4 h-4" /> Export Excel
            </Button>
          }
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
        <StatTile label="Articles suivis" icon={Package} value={catalog.length} hint="Avec suivi des quantités" />
        <StatTile
          label="Stock faible"
          icon={AlertTriangle}
          value={counts.low_stock}
          hint="Seuil d'alerte atteint"
          tone={counts.low_stock > 0 ? "warning" : "default"}
        />
        <StatTile
          label="En rupture"
          icon={PackageX}
          value={counts.out_of_stock}
          hint="À réapprovisionner"
          tone={counts.out_of_stock > 0 ? "danger" : "default"}
        />
        <StatTile label="Valeur du stock" icon={Wallet} value={formatCurrency(totalValue)} hint="Au prix de vente hors taxes" tone="primary" />
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (article, service lié, catégorie)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par état du stock"
              className="w-[185px]"
              value={filter}
              onValueChange={(value) => {
                setFilter(value as StockFilter)
                setCurrentPage(1)
              }}
              options={[
                { value: "all", label: "Tous les articles", count: catalog.length },
                { value: "in_stock", label: "En stock", count: counts.in_stock },
                { value: "low_stock", label: "Stock faible", count: counts.low_stock },
                { value: "out_of_stock", label: "En rupture", count: counts.out_of_stock },
              ]}
            />
            <FilterSelect
              label="Trier les articles"
              icon={ArrowUpDown}
              className="w-[190px]"
              value={sortBy}
              onValueChange={(value) => {
                setSortBy(value as StockSortOption)
                setCurrentPage(1)
              }}
              options={SORT_OPTIONS}
            />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filteredCatalog.length,
          itemLabel: ["article", "articles"],
        }}
      >
        {isLoading ? (
          <p role="status" className="py-16 text-center text-sm text-muted-foreground">
            Chargement du stock…
          </p>
        ) : filteredCatalog.length === 0 ? (
          <ListEmptyState
            icon={Boxes}
            title="Aucun article"
            isFiltered={isFiltered}
            description="Activez le suivi de stock sur un service (page Services) pour suivre ses quantités ici."
            onReset={resetFilters}
          />
        ) : (
          <DataTable>
            <DataTableHead>
              <DataTableRow className="hover:bg-transparent">
                <DataTableHeaderCell>Article</DataTableHeaderCell>
                <DataTableHeaderCell>État</DataTableHeaderCell>
                <DataTableHeaderCell align="right">Quantité</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className="max-[1150px]:hidden">Seuil d&apos;alerte</DataTableHeaderCell>
                <DataTableHeaderCell align="right">Prix unitaire HT</DataTableHeaderCell>
                <DataTableHeaderCell align="right">Valeur</DataTableHeaderCell>
                <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
              </DataTableRow>
            </DataTableHead>
            <DataTableBody>
              {paginatedCatalog.map((item) => {
                const title = getStockItemName(item)
                const quantity = getStockQuantity(item)
                const level = getStockLevel(item)
                return (
                  <DataTableRow key={item.id}>
                    <TruncatedTextCell className="w-full" title={title === item.name ? title : `${title} — service lié : ${item.name}`}>
                      <div className="font-semibold leading-tight">{title}</div>
                      {title !== item.name && <div className="text-xs text-muted-foreground mt-0.5">Service lié : {item.name}</div>}
                    </TruncatedTextCell>
                    <DataTableCell className="whitespace-nowrap">
                      <StatusBadge
                        variant={level === "in_stock" ? "success" : level === "low_stock" ? "warning" : "danger"}
                        label={level === "in_stock" ? "En stock" : level === "low_stock" ? "Stock faible" : "En rupture"}
                      />
                    </DataTableCell>
                    <DataTableCell align="right" className="font-bold tabular-nums whitespace-nowrap">
                      {formatStockQuantity(quantity, item.unit)}
                    </DataTableCell>
                    <DataTableCell align="right" className="text-muted-foreground tabular-nums whitespace-nowrap max-[1150px]:hidden">
                      {getStockThreshold(item).toLocaleString("fr-FR")}
                    </DataTableCell>
                    <AmountCell className="font-medium" amount={Math.round(Number(item.unitPrice) || 0)} />
                    <AmountCell amount={getStockValue(item)} />
                    <ActionsCell>
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {canRecordMovements && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 cursor-pointer"
                              aria-label={`Entrée de stock : ${title}`}
                              onClick={() => openMovement(item, "INVENTORY_IN")}
                            >
                              <ArrowDownRight className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> Entrée
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              className="gap-1 cursor-pointer"
                              disabled={quantity <= 0}
                              aria-label={`Sortie de stock : ${title}`}
                              onClick={() => openMovement(item, "INVENTORY_OUT")}
                            >
                              <ArrowUpRight className="w-3.5 h-3.5 text-red-600 dark:text-red-400" /> Sortie
                            </Button>
                          </>
                        )}
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                          aria-label={`Historique : ${title}`}
                          title="Historique des mouvements"
                          onClick={() => {
                            setHistoryItem(item)
                            setIsHistoryOpen(true)
                          }}
                        >
                          <History className="w-4 h-4" />
                        </Button>
                      </div>
                    </ActionsCell>
                  </DataTableRow>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>

      <StockMovementDialog
        isOpen={isMovementOpen}
        onOpenChange={setIsMovementOpen}
        serviceId={movementItem?.id ?? null}
        serviceName={movementItem ? getStockItemName(movementItem) : ""}
        type={movement?.type ?? null}
        availableStock={movementItem ? getStockQuantity(movementItem) : 0}
        unit={movementItem?.unit}
        onSuccess={() => void refreshStockData(true)}
      />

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
