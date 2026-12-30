"use client"

import * as React from "react"
import { ArrowDownLeft, ArrowUpRight, BookOpen, ChevronDown, Download, Plus, RotateCcw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice } from "@workspace/ui/components/popover-parts"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { PageHeader } from "@/components/features/common/PageHeader"
import { ActiveFilterTags, ListFilter, type ListFilterGroup } from "@/components/features/common/ListFilter"
import { ListEmptyState, ListLoadError, ListPanel } from "@/components/features/common/ListPanel"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { SortSelect, type UniversalSortOption } from "@/components/features/common/SortSelect"
import { ConfirmDialog } from "@/components/features/common/ConfirmDialog"
import { CreationSuccessModal } from "@/components/features/common/CreationSuccessModal"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { AccountCards, ACCOUNT_LOOK } from "./ledger/AccountCards"
import { LedgerEntryDialog } from "./ledger/LedgerEntryDialog"
import { LedgerEntryDetailsDialog } from "./ledger/LedgerEntryDetailsDialog"
import { LedgerPeriodPicker } from "./ledger/LedgerPeriodPicker"
import { LedgerProofDialog } from "./ledger/LedgerProofDialog"
import { LedgerTable } from "./ledger/LedgerTable"
import { ExpenseBreakdown, PeriodBalance } from "./ledger/PeriodSummary"
import { deleteLedgerEntryAction, getLedgerViewDataAction } from "@/app/actions/ledger.actions"
import type { LedgerEntry, LedgerFacets, LedgerSummary } from "@/lib/repositories/LedgerRepository"
import { useStore } from "@/lib/store"
import { useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useFittingRows } from "@/lib/hooks/useFittingRows"
import { formatCurrency, formatDate, formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { toUserMessage } from "@/lib/utils/action-error"
import { capitalize, countInWords } from "@/lib/utils/french"
import {
  ALL_CATEGORIES,
  ALL_TIME,
  buildLedgerAccounts,
  cleanLedgerText,
  currentMonthPeriod,
  describePeriod,
  filterLedgerEntries,
  isLinkedLedgerEntry,
  ledgerCacheKey,
  ledgerPeriodBounds,
  ledgerYears,
  summarizeLedger,
  toLedgerFilters,
  type LedgerAccountKey,
  type LedgerPeriod,
  type LedgerType,
  type LedgerView,
} from "@/lib/utils/ledger"
import { compareText } from "@/lib/utils/text"
import { Permissions } from "@/lib/permissions"

const CACHE_TTL_MS = 60_000
const SORT_OPTIONS: readonly UniversalSortOption[] = ["recent", "oldest", "amount_desc", "amount_asc"]
const LOAD_ERROR = "Le livre des comptes n'a pas pu être chargé."
const ROWS_FALLBACK = 9

interface LedgerData {
  /** Période à laquelle ces écritures correspondent. */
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
  const [accountFilter, setAccountFilter] = React.useState<"all" | LedgerAccountKey>("all")
  const [categoryFilter, setCategoryFilter] = React.useState(ALL_CATEGORIES)
  const [sortBy, setSortBy] = React.useState<UniversalSortOption>("recent")
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [currentPage, setCurrentPage] = React.useState(1)
  const [bodyRef, rowsPerPage] = useFittingRows({ row: 62, head: 10, fallback: ROWS_FALLBACK, min: 4 })

  // Le serveur donne toutes les écritures de la période ; la recherche et les filtres s'appliquent ici, sans attendre.
  const view: LedgerView = React.useMemo(() => ({ period, type: "ALL", category: ALL_CATEGORIES, search: "" }), [period])
  const cacheKey = ledgerCacheKey(view)

  const [data, setData] = React.useState<LedgerData | null>(() => {
    const cached = useStore.getState().ledgerCache?.[cacheKey]
    return cached ? { key: cacheKey, entries: cached.entries, summary: cached.summary } : null
  })
  const [facets, setFacets] = React.useState<LedgerFacets | null>(() => useStore.getState().ledgerCache?.[cacheKey]?.facets ?? null)
  const [loadError, setLoadError] = React.useState<string | null>(null)
  // Numéro de la dernière demande : une réponse lente ne remplace pas celle du mois choisi ensuite.
  const requestIdRef = React.useRef(0)

  const [isCreateMenuOpen, setIsCreateMenuOpen] = React.useState(false)
  const [dialogOpen, setDialogOpen] = React.useState(false)
  const [dialogType, setDialogType] = React.useState<LedgerType>("IN")
  const [createdEntry, setCreatedEntry] = React.useState<LedgerEntry | null>(null)
  const [entryToDelete, setEntryToDelete] = React.useState<LedgerEntry | null>(null)
  const [detailsEntry, setDetailsEntry] = React.useState<LedgerEntry | null>(null)
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false)
  const [proofEntry, setProofEntry] = React.useState<LedgerEntry | null>(null)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  const load = React.useCallback(
    async (force = false) => {
      const requestId = ++requestIdRef.current
      const cached = useStore.getState().ledgerCache?.[cacheKey]
      if (cached) {
        setData({ key: cacheKey, entries: cached.entries, summary: cached.summary })
        if (cached.facets) setFacets(cached.facets)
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

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setTypeFilter("ALL")
    setAccountFilter("all")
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
  const periodEntries = React.useMemo(() => (isCurrent ? data.entries : []), [isCurrent, data])
  const periodSummary = React.useMemo(() => summarizeLedger(periodEntries), [periodEntries])
  const isLoading = !isCurrent && !loadError
  const isFiltered = searchQuery.trim() !== "" || typeFilter !== "ALL" || accountFilter !== "all" || categoryFilter !== ALL_CATEGORIES
  const isAllTime = period.year === "all" && !period.day
  const periodLabel = describePeriod(period)

  const accounts = React.useMemo(() => buildLedgerAccounts(facets?.monthly ?? [], getLocalTodayIso()), [facets])
  const usedAccounts = accounts.filter((account) => account.methods.length > 0).length
  const available = accounts.reduce((sum, account) => sum + account.balance, 0)

  const sortedEntries = React.useMemo(() => {
    const matching = filterLedgerEntries(periodEntries, { type: typeFilter, account: accountFilter, category: categoryFilter, search: debouncedSearch })
    if (sortBy === "recent") return matching
    if (sortBy === "oldest") return [...matching].reverse()
    return [...matching].sort((a, b) => (sortBy === "amount_desc" ? b.amount - a.amount : a.amount - b.amount))
  }, [periodEntries, typeFilter, accountFilter, categoryFilter, debouncedSearch, sortBy])

  const resetKey = [cacheKey, typeFilter, accountFilter, categoryFilter, debouncedSearch, sortBy].join("|")
  React.useEffect(() => {
    setCurrentPage(1)
  }, [resetKey])
  const totalPages = Math.ceil(sortedEntries.length / rowsPerPage) || 1
  const safePage = Math.min(currentPage, totalPages)
  const visibleEntries = sortedEntries.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage)

  const categoryGroup: ListFilterGroup = React.useMemo(() => {
    const totals = new Map<string, number>()
    for (const entry of periodEntries) totals.set(entry.category, (totals.get(entry.category) ?? 0) + 1)
    // Une catégorie choisie reste proposée même si la période affichée n'en contient aucune.
    if (categoryFilter !== ALL_CATEGORIES && !totals.has(categoryFilter)) totals.set(categoryFilter, 0)
    return {
      label: "Catégorie",
      value: categoryFilter,
      neutral: ALL_CATEGORIES,
      options: [...totals].sort(([a], [b]) => compareText(a, b)).map(([value, count]) => ({ value, label: value || "Sans catégorie", count })),
      onValueChange: setCategoryFilter,
    }
  }, [periodEntries, categoryFilter])
  const accountGroup: ListFilterGroup = {
    label: "Compte",
    value: accountFilter,
    neutral: "all",
    options: accounts.map(({ key }) => ({ value: key, label: ACCOUNT_LOOK[key].label })),
    onValueChange: (value) => setAccountFilter(value as "all" | LedgerAccountKey),
  }

  // L'export part de la période affichée, et non de tout l'historique.
  const exportBounds = ledgerPeriodBounds(period)
  const exportPeriod = exportBounds
    ? period.month === "all" && !period.day
      ? { initialPeriod: `year:${period.year}` as const }
      : { initialPeriod: "custom" as const, initialBounds: exportBounds }
    : { initialPeriod: "all" as const }

  const openCreate = (type: LedgerType) => {
    setIsCreateMenuOpen(false)
    setDialogType(type)
    setDialogOpen(true)
  }

  const openDetails = (entry: LedgerEntry) => {
    setDetailsEntry(entry)
    setIsDetailsOpen(true)
  }

  const handleCreated = (entry: LedgerEntry) => {
    // L'écriture enregistrée doit être visible : on lève les filtres qui la cacheraient et on affiche son mois.
    if (searchQuery.trim() !== "") setSearchQuery("")
    if (filterLedgerEntries([entry], { type: typeFilter, account: accountFilter, category: categoryFilter, search: "" }).length === 0) resetFilters()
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
    <div className="@container/livre flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Livre des comptes"
        illustration="pieces"
        description={
          !facets ? (
            "Lecture des comptes…"
          ) : usedAccounts === 0 ? (
            "Les règlements de factures s'inscriront ici tout seuls."
          ) : (
            <>
              {available >= 0 ? (
                <>
                  <strong className="font-bold text-foreground tabular-nums">{formatCurrency(available)}</strong> disponibles aujourd&apos;hui
                  {usedAccounts > 1 ? ` sur ${countInWords(usedAccounts, "m")} comptes.` : "."}
                </>
              ) : (
                <>
                  Il est sorti <strong className="font-bold text-foreground tabular-nums">{formatCurrency(-available)}</strong> de plus qu&apos;il n&apos;est entré.
                </>
              )}
              {isCurrent && (
                <span className="tabular-nums @min-[960px]/livre:hidden">
                  {" "}
                  {capitalize(periodLabel)} : {formatNumberOnly(periodSummary.totalIn)} entrés, {formatNumberOnly(periodSummary.totalOut)} sortis.
                </span>
              )}
            </>
          )
        }
        actions={
          <>
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
              <Download /> Exporter
            </Button>
            {canCreate && (
              <Popover open={isCreateMenuOpen} onOpenChange={setIsCreateMenuOpen}>
                <PopoverTrigger asChild>
                  <Button>
                    <Plus /> Nouvelle écriture <ChevronDown className="size-4 opacity-80" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent align="end" aria-label="Nouvelle écriture" className="w-[290px] p-2">
                  <PopoverChoice icon={ArrowDownLeft} tone="turquoise" title="Nouvelle recette" hint="De l'argent est entré" onClick={() => openCreate("IN")} />
                  <PopoverChoice icon={ArrowUpRight} tone="ambre" title="Nouvelle dépense" hint="De l'argent est sorti" onClick={() => openCreate("OUT")} />
                </PopoverContent>
              </Popover>
            )}
          </>
        }
      />

      {facets && <AccountCards accounts={accounts} value={accountFilter} onChange={setAccountFilter} />}

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <>
            <div className="flex flex-wrap items-center gap-2">
              <LedgerPeriodPicker period={period} years={ledgerYears(facets, period.year)} onChange={setPeriod} />
              <SegmentedControl
                label="Recettes et dépenses"
                value={typeFilter}
                onChange={setTypeFilter}
                className="shrink-0 flex-nowrap [&>button]:px-2.5"
                options={[
                  { value: "ALL", label: "Tout" },
                  { value: "IN", label: "Entrées" },
                  { value: "OUT", label: "Sorties" },
                ]}
              />
              <div className="flex min-w-0 flex-1 basis-[270px] items-center gap-0.5">
                <SearchBar placeholder="Rechercher" value={searchQuery} onChange={setSearchQuery} className="mr-1 min-w-0 flex-1" />
                <ListFilter groups={[accountGroup, categoryGroup]} compact />
                <SortSelect value={sortBy} onValueChange={setSortBy} options={SORT_OPTIONS} className="px-2.5 [&_[data-slot=select-value]]:sr-only" />
                {isFiltered && (
                  <Button type="button" variant="ghost" size="icon" title="Réinitialiser les filtres" onClick={resetFilters} className="text-muted-foreground">
                    <RotateCcw />
                    <span className="sr-only">Réinitialiser les filtres</span>
                  </Button>
                )}
              </div>
            </div>
            {/* Le compte choisi se voit déjà sur sa carte. */}
            <ActiveFilterTags groups={[categoryGroup]} />
          </>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: sortedEntries.length,
          itemLabel: ["écriture", "écritures"],
        }}
        aside={
          // Le débord de 16 px laisse leur ombre aux cartes quand la colonne défile.
          <div className="-mx-4 -mb-6 hidden max-h-[calc(100%+1.5rem)] w-[362px] shrink-0 flex-col gap-4 self-start overflow-y-auto overscroll-contain px-4 pb-6 @min-[960px]/livre:flex">
            <ExpenseBreakdown
              entries={periodEntries}
              periodLabel={periodLabel}
              category={categoryFilter === ALL_CATEGORIES ? null : categoryFilter}
              onChooseCategory={(category) => {
                setCategoryFilter(category ?? ALL_CATEGORIES)
                if (category && typeFilter === "IN") setTypeFilter("ALL")
              }}
            />
            <PeriodBalance summary={periodSummary} periodLabel={periodLabel} />
          </div>
        }
      >
        {loadError && <ListLoadError message={loadError} onRetry={() => void load(true)} />}
        {isLoading ? (
          <p role="status" className="py-16 text-center text-sm text-muted-foreground">
            Lecture des écritures…
          </p>
        ) : visibleEntries.length === 0 ? (
          !loadError && (
            <ListEmptyState
              icon={BookOpen}
              illustration="pieces"
              title="Aucune écriture"
              isFiltered={isFiltered}
              description={
                isAllTime
                  ? "Les règlements de factures s'inscrivent ici automatiquement. Ajoutez vos autres recettes et vos dépenses."
                  : `Rien n'est enregistré pour cette période (${periodLabel}).`
              }
              onReset={resetFilters}
              createLabel="Nouvelle recette"
              onCreate={canCreate && isAllTime ? () => openCreate("IN") : undefined}
            />
          )
        ) : (
          <LedgerTable entries={visibleEntries} canDelete={canDeleteEntry} onOpen={openDetails} onOpenProof={setProofEntry} onDelete={setEntryToDelete} />
        )}
      </ListPanel>

      <LedgerEntryDialog isOpen={dialogOpen} onOpenChange={setDialogOpen} defaultType={dialogType} onSuccess={handleCreated} />

      {/* L'écriture reste en mémoire pendant la fermeture animée : la fiche ne se vide pas sous les yeux. */}
      <LedgerEntryDetailsDialog
        isOpen={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        entry={detailsEntry}
        onDeleteRequest={detailsEntry && canDeleteEntry(detailsEntry) ? setEntryToDelete : undefined}
      />

      <LedgerProofDialog entry={proofEntry} onOpenChange={(open) => !open && setProofEntry(null)} />

      <ConfirmDialog
        open={entryToDelete !== null}
        onOpenChange={(open) => !open && setEntryToDelete(null)}
        title={entryToDelete?.type === "IN" ? "Supprimer cette recette\u00a0?" : "Supprimer cette dépense\u00a0?"}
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
