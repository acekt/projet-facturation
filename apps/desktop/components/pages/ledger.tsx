"use client"

import * as React from "react"
import {
  AlertCircle,
  ArrowLeftRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  DownloadCloud,
  Eye,
  Image as ImageIcon,
  Lock,
  Minus,
  MoreVertical,
  Plus,
  Tag,
  Trash2,
} from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { StatusBadge } from "@workspace/ui/components/status-badge"
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  DateCell,
  TruncatedTextCell,
  AmountCell,
  ActionsCell,
} from "@workspace/ui/components/data-table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { PageHeader } from "@/components/features/common/PageHeader"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { SortSelect, type UniversalSortOption } from "@/components/features/common/SortSelect"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { LedgerEntryDialog } from "./ledger/LedgerEntryDialog"
import { LedgerKPIs } from "./ledger/LedgerKPIs"
import { LedgerEntryDetailsDialog } from "./ledger/LedgerEntryDetailsDialog"
import { LedgerProofDialog } from "./ledger/LedgerProofDialog"
import { deleteLedgerEntryAction, getLedgerViewDataAction } from "@/app/actions/ledger.actions"
import type { LedgerEntry, LedgerFacets, LedgerSummary } from "@/lib/repositories/LedgerRepository"
import { useStore } from "@/lib/store"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { cn, formatCurrency, formatDate } from "@/lib/utils"
import { toUserMessage } from "@/lib/utils/action-error"
import { compareText } from "@/lib/utils/text"
import {
  ALL_CATEGORIES,
  ALL_TIME,
  cleanLedgerText,
  currentMonthPeriod,
  describePeriod,
  isLinkedLedgerEntry,
  ledgerCacheKey,
  ledgerPeriodBounds,
  ledgerYears,
  MONTHS_FR,
  shiftPeriod,
  toLedgerFilters,
  type LedgerPeriod,
  type LedgerType,
  type LedgerView,
} from "@/lib/utils/ledger"
import { Permissions } from "@/lib/permissions"

const ITEMS_PER_PAGE = 9
const CACHE_TTL_MS = 60_000
const SORT_OPTIONS: readonly UniversalSortOption[] = ["recent", "oldest", "amount_desc", "amount_asc"]
const LOAD_ERROR = "Le livre des comptes n'a pas pu être chargé."

interface LedgerData {
  /** Vue à laquelle ces écritures correspondent. */
  key: string
  entries: LedgerEntry[]
  summary: LedgerSummary | null
}

export function LedgerPage() {
  const user = useStore((state) => state.user)
  const canCreate = Permissions.createLedgerEntry(user?.role)
  // Même règle que le serveur : écriture manuelle (non liée), et pour l'opérateur seulement les siennes.
  const canDeleteEntry = (entry: LedgerEntry) =>
    !isLinkedLedgerEntry(entry) &&
    Permissions.deleteManualLedgerEntry(user?.role, Boolean(user?.id) && entry.created_by === user?.id)

  const [period, setPeriod] = React.useState<LedgerPeriod>(() => currentMonthPeriod())
  const [typeFilter, setTypeFilter] = React.useState<"ALL" | LedgerType>("ALL")
  const [categoryFilter, setCategoryFilter] = React.useState(ALL_CATEGORIES)
  const [sortBy, setSortBy] = React.useState<UniversalSortOption>("recent")
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [currentPage, setCurrentPage] = React.useState(1)

  const view: LedgerView = React.useMemo(
    () => ({ period, type: typeFilter, category: categoryFilter, search: debouncedSearch }),
    [period, typeFilter, categoryFilter, debouncedSearch]
  )
  const cacheKey = ledgerCacheKey(view)

  const [data, setData] = React.useState<LedgerData | null>(() => {
    const cached = useStore.getState().ledgerCache?.[cacheKey]
    return cached ? { key: cacheKey, entries: cached.entries, summary: cached.summary } : null
  })
  const [facets, setFacets] = React.useState<LedgerFacets | null>(() => useStore.getState().ledgerCache?.[cacheKey]?.facets ?? null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  // Numéro de la dernière demande : une réponse lente ne remplace pas celle du mois choisi ensuite.
  const requestIdRef = React.useRef(0)

  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [dialogType, setDialogType] = React.useState<LedgerType>("IN")
  const [createdEntry, setCreatedEntry] = React.useState<LedgerEntry | null>(null)
  const [entryToDelete, setEntryToDelete] = React.useState<LedgerEntry | null>(null)
  const [detailsEntry, setDetailsEntry] = React.useState<LedgerEntry | null>(null)
  const [proofEntry, setProofEntry] = React.useState<LedgerEntry | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  const load = React.useCallback(
    async (force = false) => {
      const requestId = ++requestIdRef.current
      const cached = useStore.getState().ledgerCache?.[cacheKey]
      if (cached) {
        setData({ key: cacheKey, entries: cached.entries, summary: cached.summary })
        setLoadError(null)
        if (!force && Date.now() - cached.fetchedAt < CACHE_TTL_MS) return
      }
      try {
        const res = await getLedgerViewDataAction(toLedgerFilters(view))
        if (requestId !== requestIdRef.current) return
        if (!res.success || !res.data) {
          setLoadError(toUserMessage(res.error, LOAD_ERROR))
          return
        }
        setLoadError(null)
        setData({ key: cacheKey, entries: res.data.entries, summary: res.data.summary })
        setFacets(res.data.facets ?? null)
        useStore.getState().setLedgerCacheEntry(cacheKey, res.data.entries, res.data.summary, res.data.facets)
      } catch {
        if (requestId === requestIdRef.current) setLoadError(LOAD_ERROR)
      }
    },
    [cacheKey, view]
  )

  React.useEffect(() => {
    void load()
  }, [load])

  const reload = React.useCallback(() => {
    // Un règlement ou une synchronisation touche n'importe quel mois : toutes les vues gardées sont périmées.
    useStore.getState().invalidateLedgerCache()
    void load(true)
  }, [load])

  React.useEffect(() => {
    window.addEventListener("facturier:data-refresh", reload)
    return () => window.removeEventListener("facturier:data-refresh", reload)
  }, [reload])

  React.useEffect(() => {
    setCurrentPage(1)
  }, [cacheKey, sortBy])

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setTypeFilter("ALL")
    setCategoryFilter(ALL_CATEGORIES)
  }, [])

  // Une recherche venue de Ctrl+K porte sur tout l'historique, pas seulement sur le mois en cours.
  useCommandFilter("ledger", {
    setSearchQuery: (query) => {
      if (query) setPeriod(ALL_TIME)
      setSearchQuery(query)
    },
    resetFilters,
  })

  // Tant que la nouvelle période n'est pas arrivée, on n'affiche pas les écritures de la précédente sous son titre.
  const isCurrent = data?.key === cacheKey
  const entries = isCurrent ? data.entries : []
  const summary = isCurrent ? data.summary : null
  const isLoading = !isCurrent && !loadError
  const isFiltered = searchQuery.trim() !== "" || typeFilter !== "ALL" || categoryFilter !== ALL_CATEGORIES
  const isAllTime = period.year === "all" && !period.day
  const thisMonth = currentMonthPeriod()
  const isThisMonth = !period.day && period.year === thisMonth.year && period.month === thisMonth.month
  const canShift = period.year !== "all" && !period.day
  // L'export part de la période affichée, et non de tout l'historique.
  const exportBounds = ledgerPeriodBounds(period)
  const exportPeriod = exportBounds
    ? period.month === "all" && !period.day
      ? { initialPeriod: `year:${period.year}` as const }
      : { initialPeriod: "custom" as const, initialBounds: exportBounds }
    : { initialPeriod: "all" as const }

  const sortedEntries =
    sortBy === "recent"
      ? entries
      : sortBy === "oldest"
        ? [...entries].reverse()
        : [...entries].sort((a, b) => (sortBy === "amount_desc" ? b.amount - a.amount : a.amount - b.amount))
  const totalPages = Math.ceil(sortedEntries.length / ITEMS_PER_PAGE) || 1
  const safePage = Math.min(currentPage, totalPages)
  const visibleEntries = sortedEntries.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)

  const categoryOptions = React.useMemo(() => {
    const names = new Set(facets?.categories ?? [])
    if (categoryFilter !== ALL_CATEGORIES) names.add(categoryFilter)
    return [
      { value: ALL_CATEGORIES, label: "Toutes les catégories" },
      ...[...names].sort(compareText).map((name) => ({ value: name, label: name })),
    ]
  }, [facets, categoryFilter])

  const openCreate = (type: LedgerType) => {
    setDialogType(type)
    setDialogOpen(true)
  }

  const handleCreated = (entry: LedgerEntry) => {
    // L'écriture enregistrée doit être visible : on lève les filtres qui la cacheraient et on affiche son mois.
    if (searchQuery.trim() !== "") setSearchQuery("")
    if (typeFilter !== "ALL" && typeFilter !== entry.type) setTypeFilter("ALL")
    if (categoryFilter !== ALL_CATEGORIES && categoryFilter !== entry.category) setCategoryFilter(ALL_CATEGORIES)
    const [year = "", month = ""] = entry.date.split("-")
    const isInPeriod = period.day
      ? period.day === entry.date
      : isAllTime || (period.year === year && (period.month === "all" || period.month === month))
    if (!isInPeriod) setPeriod({ year, month, day: "" })
    setCreatedEntry(entry)
    reload()
  }

  const handleDelete = async (): Promise<boolean> => {
    if (!entryToDelete) return true
    const failure = "L'écriture n'a pas pu être supprimée."
    try {
      const res = await deleteLedgerEntryAction(entryToDelete.id)
      if (!res.success) {
        toast.error(toUserMessage(res.error, failure))
        return false
      }
      toast.success(entryToDelete.type === "IN" ? "Recette supprimée." : "Dépense supprimée.")
      reload()
      return true
    } catch {
      toast.error(failure)
      return false
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-3">
      <div className="shrink-0 bg-background z-10 space-y-3">
        <PageHeader
          title="Livre des comptes"
          description="Suivez l'argent qui entre et qui sort de l'entreprise"
          actions={
            <>
              <Button variant="outline" onClick={() => setIsExportModalOpen(true)} className="gap-2 hidden sm:flex cursor-pointer">
                <DownloadCloud className="w-4 h-4" /> Export Excel
              </Button>
              {canCreate && (
                <>
                  <Button variant="outline" className="gap-2 cursor-pointer" onClick={() => openCreate("OUT")}>
                    <Minus className="w-4 h-4" /> Nouvelle dépense
                  </Button>
                  <Button className="gap-2 cursor-pointer" onClick={() => openCreate("IN")}>
                    <Plus className="w-4 h-4" /> Nouvelle recette
                  </Button>
                </>
              )}
            </>
          }
        />

        <div role="group" aria-label="Période affichée" className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 rounded-xl cursor-pointer"
            aria-label={period.month === "all" ? "Année précédente" : "Mois précédent"}
            title={period.month === "all" ? "Année précédente" : "Mois précédent"}
            disabled={!canShift}
            onClick={() => setPeriod((prev) => shiftPeriod(prev, -1) ?? prev)}
          >
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Select
            value={period.month}
            onValueChange={(month) => setPeriod((prev) => ({ year: prev.year === "all" ? thisMonth.year : prev.year, month, day: "" }))}
          >
            <SelectTrigger aria-label="Mois" className="w-[150px] h-10 rounded-xl bg-card border-border text-xs font-medium">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all" className="text-xs">Tous les mois</SelectItem>
              {MONTHS_FR.map((m) => (
                <SelectItem key={m.value} value={m.value} className="text-xs">
                  {m.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={period.year}
            onValueChange={(year) => setPeriod((prev) => (year === "all" ? ALL_TIME : { year, month: prev.month, day: "" }))}
          >
            <SelectTrigger aria-label="Année" className="w-[160px] h-10 rounded-xl bg-card border-border text-xs font-medium tabular-nums">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all" className="text-xs">Toutes les années</SelectItem>
              {ledgerYears(facets, period.year).map((year) => (
                <SelectItem key={year} value={year} className="text-xs">
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 rounded-xl cursor-pointer"
            aria-label={period.month === "all" ? "Année suivante" : "Mois suivant"}
            title={period.month === "all" ? "Année suivante" : "Mois suivant"}
            disabled={!canShift}
            onClick={() => setPeriod((prev) => shiftPeriod(prev, 1) ?? prev)}
          >
            <ChevronRight className="w-4 h-4" />
          </Button>
          <div className="w-[190px]">
            <DatePicker
              label="Un jour précis"
              clearable
              value={period.day}
              onChange={(day) =>
                setPeriod((prev) => (day ? { year: day.slice(0, 4), month: day.slice(5, 7), day } : { ...prev, day: "" }))
              }
              placeholder="Un jour précis"
              className="h-10 text-xs rounded-xl bg-card"
            />
          </div>
          {!isThisMonth && (
            <Button variant="ghost" size="sm" className="cursor-pointer" onClick={() => setPeriod(currentMonthPeriod())}>
              Ce mois-ci
            </Button>
          )}
          {!isAllTime && (
            <Button variant="ghost" size="sm" className="cursor-pointer" onClick={() => setPeriod(ALL_TIME)}>
              Tout l&apos;historique
            </Button>
          )}
        </div>
      </div>

      <LedgerKPIs summary={summary} periodLabel={describePeriod(period)} />

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (libellé, personne, référence, catégorie)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par nature"
              icon={ArrowLeftRight}
              className="w-[190px]"
              value={typeFilter}
              onValueChange={(value) => setTypeFilter(value as "ALL" | LedgerType)}
              options={[
                { value: "ALL", label: "Recettes et dépenses" },
                { value: "IN", label: "Recettes" },
                { value: "OUT", label: "Dépenses" },
              ]}
            />
            <FilterSelect
              label="Filtrer par catégorie"
              icon={Tag}
              className="w-[215px]"
              value={categoryFilter}
              onValueChange={setCategoryFilter}
              options={categoryOptions}
            />
            <SortSelect value={sortBy} onValueChange={setSortBy} options={SORT_OPTIONS} />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: sortedEntries.length,
          itemLabel: ["écriture", "écritures"],
        }}
      >
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{loadError}</span>
            <Button variant="outline" size="sm" className="cursor-pointer text-foreground" onClick={() => void load(true)}>
              Réessayer
            </Button>
          </div>
        )}
        {isLoading ? (
          <p role="status" className="py-16 text-center text-sm text-muted-foreground">
            Chargement des écritures…
          </p>
        ) : visibleEntries.length === 0 ? (
          !loadError && (
            <ListEmptyState
              icon={BookOpen}
              title="Aucune écriture"
              isFiltered={isFiltered}
              description={
                isAllTime
                  ? "Les règlements de factures s'inscrivent ici automatiquement. Ajoutez vos autres recettes et vos dépenses."
                  : `Rien n'est enregistré pour cette période (${describePeriod(period)}).`
              }
              onReset={resetFilters}
              createLabel="Nouvelle recette"
              onCreate={canCreate && isAllTime ? () => openCreate("IN") : undefined}
            />
          )
        ) : (
          <DataTable>
            <DataTableHead>
              <DataTableRow className="hover:bg-transparent">
                <DataTableHeaderCell>Date</DataTableHeaderCell>
                <DataTableHeaderCell>Nature</DataTableHeaderCell>
                <DataTableHeaderCell>Libellé et catégorie</DataTableHeaderCell>
                <DataTableHeaderCell className="max-[1150px]:hidden">Payeur ou bénéficiaire</DataTableHeaderCell>
                <DataTableHeaderCell>Règlement</DataTableHeaderCell>
                <DataTableHeaderCell className="hidden 2xl:table-cell">Saisie par</DataTableHeaderCell>
                <DataTableHeaderCell align="right">Montant</DataTableHeaderCell>
                <DataTableHeaderCell align="right" stickyEnd>Actions</DataTableHeaderCell>
              </DataTableRow>
            </DataTableHead>
            <DataTableBody>
              {visibleEntries.map((entry) => {
                const isIncome = entry.type === "IN"
                const hasProof = Boolean(entry.proofImage || entry.hasProofImage)
                const description = cleanLedgerText(entry.description)
                const reference = cleanLedgerText(entry.reference)
                return (
                  <DataTableRow key={entry.id}>
                    <DateCell>{formatDate(entry.date) || "—"}</DateCell>
                    <DataTableCell>
                      <StatusBadge variant={isIncome ? "success" : "danger"} label={isIncome ? "Entrée" : "Sortie"} />
                    </DataTableCell>
                    <TruncatedTextCell className="w-full min-w-[200px] max-w-none" title={`${description} — ${entry.category}`}>
                      <div className="font-medium line-clamp-1">{description || "Sans libellé"}</div>
                      <div className="text-xs text-muted-foreground line-clamp-1">{entry.category}</div>
                    </TruncatedTextCell>
                    <TruncatedTextCell className="min-w-[120px] max-w-[170px] max-[1150px]:hidden" title={entry.counterparty || undefined}>
                      {entry.counterparty || "—"}
                    </TruncatedTextCell>
                    {/* Mode et référence dans la même colonne : à deux, elles poussaient le montant hors de l'écran (1366 px). */}
                    <DataTableCell className="font-normal whitespace-nowrap">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div>{entry.paymentMethod}</div>
                          {reference && <div className="font-mono text-xs text-muted-foreground">{reference}</div>}
                        </div>
                        {hasProof && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7 text-primary cursor-pointer"
                            aria-label={`Voir le justificatif : ${reference || description}`}
                            title="Voir le justificatif"
                            onClick={() => setProofEntry(entry)}
                          >
                            <ImageIcon className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>
                    </DataTableCell>
                    <TruncatedTextCell className="hidden 2xl:table-cell min-w-[110px] max-w-[160px] text-muted-foreground" title={entry.createdByName || undefined}>
                      {entry.createdByName || "—"}
                    </TruncatedTextCell>
                    <AmountCell className={cn(isIncome ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
                      {isIncome ? "+" : "−"}{formatCurrency(entry.amount)}
                    </AmountCell>
                    <ActionsCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-foreground cursor-pointer"
                            aria-label={`Actions : ${description || reference}`}
                          >
                            <MoreVertical className="w-4 h-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-56 bg-card border-border">
                          <DropdownMenuItem className="gap-2 cursor-pointer" onClick={() => setDetailsEntry(entry)}>
                            <Eye className="w-4 h-4" /> Voir les détails
                          </DropdownMenuItem>
                          {hasProof && (
                            <DropdownMenuItem className="gap-2 cursor-pointer" onClick={() => setProofEntry(entry)}>
                              <ImageIcon className="w-4 h-4" /> Voir le justificatif
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuSeparator />
                          {canDeleteEntry(entry) ? (
                            <DropdownMenuItem
                              className="gap-2 text-destructive focus:text-destructive cursor-pointer"
                              onClick={() => setEntryToDelete(entry)}
                            >
                              <Trash2 className="w-4 h-4" /> Supprimer
                            </DropdownMenuItem>
                          ) : (
                            <DropdownMenuItem disabled className="gap-2">
                              <Lock className="w-4 h-4" />
                              {isLinkedLedgerEntry(entry) ? "Liée à un document" : "Saisie par une autre personne"}
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </ActionsCell>
                  </DataTableRow>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>

      <LedgerEntryDialog isOpen={dialogOpen} onOpenChange={setDialogOpen} defaultType={dialogType} onSuccess={handleCreated} />

      <LedgerEntryDetailsDialog
        isOpen={detailsEntry !== null}
        onOpenChange={(open) => !open && setDetailsEntry(null)}
        entry={detailsEntry}
        onDeleteRequest={detailsEntry && canDeleteEntry(detailsEntry) ? setEntryToDelete : undefined}
      />

      <LedgerProofDialog entry={proofEntry} onOpenChange={(open) => !open && setProofEntry(null)} />

      <ConfirmDialog
        open={entryToDelete !== null}
        onOpenChange={(open) => !open && setEntryToDelete(null)}
        title={entryToDelete?.type === "IN" ? "Supprimer cette recette ?" : "Supprimer cette dépense ?"}
        description={
          entryToDelete
            ? `« ${cleanLedgerText(entryToDelete.description)} », ${formatCurrency(entryToDelete.amount)}, le ${formatDate(entryToDelete.date)}. Les totaux seront recalculés et la suppression sera notée au journal d'audit.`
            : ""
        }
        confirmLabel="Supprimer"
        pendingLabel="Suppression…"
        onConfirm={handleDelete}
      />

      <CreationSuccessModal
        isOpen={createdEntry !== null}
        onOpenChange={(open) => !open && setCreatedEntry(null)}
        title={createdEntry?.type === "OUT" ? "Dépense enregistrée" : "Recette enregistrée"}
        subtitle="Elle figure maintenant dans le livre des comptes."
        details={[
          { label: "Libellé", value: createdEntry?.description || "—" },
          { label: "Catégorie", value: createdEntry?.category || "—" },
          { label: "Mode de règlement", value: createdEntry?.paymentMethod || "—" },
          { label: "Montant", value: formatCurrency(createdEntry?.amount || 0), isAmount: true },
        ]}
        onClose={() => setCreatedEntry(null)}
      />

      <DataExportModal open={isExportModalOpen} onOpenChange={setIsExportModalOpen} defaultScope="ledger" initialStatus={typeFilter} {...exportPeriod} />
    </div>
  )
}
