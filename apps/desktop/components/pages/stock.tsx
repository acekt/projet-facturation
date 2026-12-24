"use client"

import * as React from "react"
import { Package, AlertTriangle, ArrowDown, ArrowUp, Activity, DownloadCloud, Filter } from "lucide-react"
import { useStore } from "@/lib/store"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SortSelect } from "@/components/features/common/SortSelect"
import { SearchBar } from "@workspace/ui/components/search-bar"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Button } from "@workspace/ui/components/button"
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
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { cn, formatCurrency } from "@/lib/utils"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useCommandFilter } from "@/lib/command-navigation"
import { getStockCatalog } from "@/app/actions/stock.actions"
import { StockMovementDialog } from "./stock/StockMovementDialog"
import { StockHistoryDialog } from "./stock/StockHistoryDialog"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { Permissions } from "@/lib/permissions"

function getPhysicalStockTitle(item: { name: string; stockItemName?: string | null }): string {
  if (item.stockItemName && item.stockItemName.trim() !== "") {
    return item.stockItemName.trim()
  }
  const cleaned = (item.name || "")
    .trim()
    .replace(/^(achat\s+et\s+installation\s+d['’]|achat\s+et\s+installation\s+de\s+|achat\s+d['’]|achat\s+de\s+|achat\s+|fourniture\s+et\s+pose\s+d['’]|fourniture\s+et\s+pose\s+de\s+|fourniture\s+d['’]|fourniture\s+de\s+|vente\s+d['’]|vente\s+de\s+)/i, "")
    .trim()
  if (!cleaned) return item.name
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

type StockSortOption = "name_asc" | "stock_asc" | "stock_desc" | "value_desc"

const ITEMS_PER_PAGE = 9

export function StockPage() {
  // Entrées et sorties manuelles : administrateur et opérateur (même règle que le serveur, ADR-0090 amendement 1).
  const currentUser = useStore((state) => state.user)
  const canRecordMovements = Permissions.recordStockMovement(currentUser?.role)
  const cachedCatalog = useStore((state) => state.stockCatalog)
  const setStockCatalog = useStore((state) => state.setStockCatalog)
  const refreshStockData = useStore((state) => state.refreshStockData)

  const [catalog, setCatalog] = React.useState<any[]>(() => cachedCatalog || [])
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [filter, setFilter] = React.useState<"all" | "in_stock" | "low_stock" | "out_of_stock">("all")
  useCommandFilter("stock", setSearchQuery, (status) => {
    if (["all", "in_stock", "low_stock", "out_of_stock"].includes(status)) {
      setFilter(status as "all" | "in_stock" | "low_stock" | "out_of_stock")
    }
  })
  const [sortBy, setSortBy] = React.useState<string>("recent")
  const [currentPage, setCurrentPage] = React.useState(1)

  const [movementDialog, setMovementDialog] = React.useState<{
    isOpen: boolean
    type: "INVENTORY_IN" | "INVENTORY_OUT" | null
    serviceId: string | null
    serviceName: string
    availableStock?: number
  }>({ isOpen: false, type: null, serviceId: null, serviceName: "", availableStock: 0 })
  const [historyDialog, setHistoryDialog] = React.useState<{
    isOpen: boolean
    serviceId: string | null
    serviceName: string
    stockItemName?: string | null
  }>({ isOpen: false, serviceId: null, serviceName: "", stockItemName: "" })

  React.useEffect(() => {
    if (cachedCatalog && cachedCatalog.length > 0) {
      setCatalog(cachedCatalog)
    }
  }, [cachedCatalog])

  const loadCatalog = React.useCallback(async (force = false) => {
    const state = useStore.getState()
    if (!force && state.stockCatalog.length > 0 && state.lastStockFetchAt && Date.now() - state.lastStockFetchAt < 60_000) {
      setCatalog(state.stockCatalog)
      return
    }
    const res = await getStockCatalog()
    if (res.success && res.data) {
      React.startTransition(() => {
        setCatalog(res.data)
        setStockCatalog(res.data)
      })
    }
    if (force) {
      void refreshStockData(true)
    }
  }, [setStockCatalog, refreshStockData])

  React.useEffect(() => {
    void loadCatalog(false)
  }, [loadCatalog])

  React.useEffect(() => {
    setCurrentPage(1)
  }, [debouncedSearch, filter, sortBy])

  const filteredCatalog = React.useMemo(() => {
    const q = debouncedSearch.toLowerCase().trim()
    return catalog
      .filter((item) => {
        const physicalTitle = getPhysicalStockTitle(item).toLowerCase()
        const serviceTitle = (item.name || "").toLowerCase()
        const matchSearch = !q || physicalTitle.includes(q) || serviceTitle.includes(q)
        if (!matchSearch) return false

        switch (filter) {
          case "in_stock":
            return item.stockQuantity > item.minStockAlert
          case "low_stock":
            return item.stockQuantity <= item.minStockAlert && item.stockQuantity > 0
          case "out_of_stock":
            return item.stockQuantity <= 0
          default:
            return true
        }
      })
      .sort((a, b) => {
        if (sortBy === "amount_asc" || sortBy === "stock_asc") {
          return (Number(a.stockQuantity) || 0) - (Number(b.stockQuantity) || 0)
        }
        if (sortBy === "amount_desc" || sortBy === "stock_desc") {
          return (Number(b.stockQuantity) || 0) - (Number(a.stockQuantity) || 0)
        }
        if (sortBy === "alpha_asc") {
          const titleA = getPhysicalStockTitle(a)
          const titleB = getPhysicalStockTitle(b)
          return titleA.localeCompare(titleB, "fr", { sensitivity: "base" })
        }
        if (sortBy === "oldest") {
          return String(a.id || "").localeCompare(String(b.id || ""))
        }
        // recent by default
        return String(b.id || "").localeCompare(String(a.id || ""))
      })
  }, [catalog, debouncedSearch, filter, sortBy])

  const totalPages = Math.ceil(filteredCatalog.length / ITEMS_PER_PAGE) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))
  const paginatedCatalog = React.useMemo(() => {
    return filteredCatalog.slice(
      (safePage - 1) * ITEMS_PER_PAGE,
      safePage * ITEMS_PER_PAGE
    )
  }, [filteredCatalog, safePage])

  React.useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages])

  const totalValue = catalog.reduce(
    (sum, item) => sum + Math.max(0, Number(item.stockQuantity) || 0) * Math.round(Number(item.unitPrice) || 0),
    0
  )
  const lowStockCount = catalog.filter(
    (item) => item.stockQuantity <= item.minStockAlert && item.stockQuantity > 0
  ).length
  const outOfStockCount = catalog.filter((item) => item.stockQuantity <= 0).length

  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Gestion de Stock"
          description="Gérez et suivez le stock physique de vos équipements et articles"
          actions={
            <Button
              variant="outline"
              onClick={() => setIsExportModalOpen(true)}
              className="gap-2 hidden sm:flex cursor-pointer"
            >
              <DownloadCloud className="w-4 h-4" /> Export Excel
            </Button>
          }
        />
      </div>

      {/* 4 KPIs ultra-compacts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
        <Card className="bg-card border border-border rounded-xl shadow-xs p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
          <div className="flex flex-row items-center justify-between pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Références suivies</span>
            <Package className="h-4 w-4 text-muted-foreground shrink-0" />
          </div>
          <div>
            <div className="text-2xl font-bold font-sans tabular-nums text-foreground">{catalog.length}</div>
            <p className="text-xs text-muted-foreground mt-0.5">Articles catalogués avec suivi</p>
          </div>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
          <div className="flex flex-row items-center justify-between pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Stock faible</span>
            <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
          </div>
          <div>
            <div className="text-2xl font-bold font-sans text-amber-600 tabular-nums">{lowStockCount}</div>
            <p className="text-xs text-muted-foreground mt-0.5">Seuil d'alerte atteint ou dépassé</p>
          </div>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
          <div className="flex flex-row items-center justify-between pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Ruptures de stock</span>
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
          </div>
          <div>
            <div className="text-2xl font-bold font-sans text-destructive tabular-nums">{outOfStockCount}</div>
            <p className="text-xs text-muted-foreground mt-0.5">Réapprovisionnement immédiat requis</p>
          </div>
        </Card>

        <Card className="bg-card border border-border rounded-xl shadow-xs p-3.5 py-2.5 shrink-0 flex flex-col justify-between">
          <div className="flex flex-row items-center justify-between pb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Valeur totale (FCFA)</span>
            <Activity className="h-4 w-4 text-primary shrink-0" />
          </div>
          <div>
            <div className="text-2xl font-bold font-sans text-primary whitespace-nowrap tabular-nums tracking-normal">
              {formatCurrency(totalValue)}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">Valorisation marchande du stock</p>
          </div>
        </Card>
      </div>

      {/* Conteneur Tableau Pleine Hauteur */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 w-full">
              <div className="relative flex-1 min-w-[240px]">
                <SearchBar
                  placeholder="Rechercher un article en stock ou un service lié..."
                  value={searchQuery}
                  onChange={setSearchQuery}
                  className="w-full"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Select
                  value={filter}
                  onValueChange={(value) =>
                    setFilter(value as "all" | "in_stock" | "low_stock" | "out_of_stock")
                  }
                >
                  <SelectTrigger
                    aria-label="Filtrer par état de stock"
                    className="w-full sm:w-[215px] h-10 rounded-xl bg-card border-border text-xs font-medium"
                  >
                    <div className="flex items-center gap-2 truncate">
                      <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <SelectValue placeholder="Tous les articles" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="all" className="text-xs font-medium">
                      Tous ({catalog.length})
                    </SelectItem>
                    <SelectItem value="in_stock" className="text-xs">
                      En stock ({catalog.filter((item) => item.stockQuantity > item.minStockAlert).length})
                    </SelectItem>
                    <SelectItem value="low_stock" className="text-xs">
                      Stock faible ({lowStockCount})
                    </SelectItem>
                    <SelectItem value="out_of_stock" className="text-xs">
                      Rupture ({outOfStockCount})
                    </SelectItem>
                  </SelectContent>
                </Select>

                <SortSelect
                  value={sortBy}
                  onValueChange={(val) => setSortBy(val)}
                  type="quantity"
                />
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <DataTable>
          <DataTableHead>
            <DataTableRow className="hover:bg-transparent">
              <DataTableHeaderCell className="py-2">Article en stock</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className="py-2">Quantité</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className="py-2">Alerte</DataTableHeaderCell>
              <DataTableHeaderCell className="py-2">Unité</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className="py-2">Prix unitaire</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className="py-2">Valorisation</DataTableHeaderCell>
              <DataTableHeaderCell align="right" stickyEnd className="py-2">Actions</DataTableHeaderCell>
            </DataTableRow>
          </DataTableHead>
          <DataTableBody>
            {paginatedCatalog.map((item) => {
              const physicalTitle = getPhysicalStockTitle(item)
              const unitPrice = Math.round(Number(item.unitPrice) || 0)
              const valuation = Math.max(0, Number(item.stockQuantity) || 0) * unitPrice
              return (
                <DataTableRow key={item.id}>
                  <TruncatedTextCell className="py-2" title={`${physicalTitle} — Service lié : ${item.name}`}>
                    <div className="font-semibold text-foreground leading-tight">{physicalTitle}</div>
                    <div className="text-xs text-muted-foreground mt-0.5 truncate">
                      Service lié : {item.name}
                    </div>
                  </TruncatedTextCell>
                  <DataTableCell align="right" className="py-2 font-mono font-bold tabular-nums whitespace-nowrap">
                    {item.stockQuantity}
                  </DataTableCell>
                  <DataTableCell align="right" className="py-2 font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                    {item.minStockAlert}
                  </DataTableCell>
                  <DataTableCell className="py-2 text-muted-foreground whitespace-nowrap">
                    {item.unit || "Unité"}
                  </DataTableCell>
                  <AmountCell className="py-2" amount={unitPrice} />
                  <AmountCell className="py-2" amount={valuation} />
                  <ActionsCell className="py-2">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {canRecordMovements && (<>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1 hover:bg-destructive hover:text-destructive-foreground cursor-pointer"
                        disabled={item.stockQuantity <= 0}
                        title={item.stockQuantity <= 0 ? "Stock épuisé (Rupture)" : "Enregistrer une sortie de stock"}
                        onClick={() =>
                          setMovementDialog({
                            isOpen: true,
                            type: "INVENTORY_OUT",
                            serviceId: item.id,
                            serviceName: physicalTitle,
                            availableStock: Number(item.stockQuantity) || 0,
                          })
                        }
                      >
                        <ArrowDown className="w-3 h-3" /> Sortie
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1 hover:bg-primary hover:text-primary-foreground cursor-pointer"
                        onClick={() =>
                          setMovementDialog({
                            isOpen: true,
                            type: "INVENTORY_IN",
                            serviceId: item.id,
                            serviceName: physicalTitle,
                            availableStock: Number(item.stockQuantity) || 0,
                          })
                        }
                      >
                        <ArrowUp className="w-3 h-3" /> Entrée
                      </Button>
                      </>)}
                      <Button
                        variant="ghost"
                        size="sm"
                        className="cursor-pointer"
                        onClick={() =>
                          setHistoryDialog({
                            isOpen: true,
                            serviceId: item.id,
                            serviceName: item.name,
                            stockItemName: physicalTitle,
                          })
                        }
                      >
                        Historique
                      </Button>
                    </div>
                  </ActionsCell>
                </DataTableRow>
              )
            })}
          </DataTableBody>
        </DataTable>
        {filteredCatalog.length === 0 && (
          <div className="p-8 text-center text-muted-foreground rounded-xl border border-border bg-card">
            Aucun article ne correspond à votre recherche.
          </div>
        )}
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/40 shrink-0 flex items-center justify-between">
            <Pagination
              currentPage={safePage}
              totalPages={totalPages}
              onPageChange={setCurrentPage}
            />
          </div>
        </div>
      </div>

      <StockMovementDialog
        isOpen={movementDialog.isOpen}
        onOpenChange={(open) => setMovementDialog((prev) => ({ ...prev, isOpen: open }))}
        serviceId={movementDialog.serviceId}
        serviceName={movementDialog.serviceName}
        type={movementDialog.type}
        availableStock={movementDialog.availableStock}
        onSuccess={() => void loadCatalog(true)}
      />

      <StockHistoryDialog
        isOpen={historyDialog.isOpen}
        onOpenChange={(open) => setHistoryDialog((prev) => ({ ...prev, isOpen: open }))}
        serviceId={historyDialog.serviceId}
        serviceName={historyDialog.serviceName}
        stockItemName={historyDialog.stockItemName}
      />

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        defaultScope="stock"
        initialEntity="stock"
      />
    </div>
  )
}
