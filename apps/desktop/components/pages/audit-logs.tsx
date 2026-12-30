"use client"

import * as React from "react"
import { Download, ShieldCheck } from "lucide-react"
import { getPaginatedAuditLogs } from "@/app/actions/audit.actions"
import { Button } from "@workspace/ui/components/button"
import { ActiveFilterTags, ListFilter, type ListFilterGroup } from "@/components/features/common/ListFilter"
import { ListEmptyState, ListLoadError, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SortSelect } from "@/components/features/common/SortSelect"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { AuditEventDialog } from "./audit/AuditEventDialog"
import { AuditTable, type AuditLogItem } from "./audit/AuditTable"
import { toUserMessage } from "@/lib/utils/action-error"
import { AUDIT_ACTION_FILTERS, AUDIT_PAGE_SIZE, auditCacheKey } from "@/lib/utils/audit-view"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useFittingRows } from "@/lib/hooks/useFittingRows"
import { useCommandFilter } from "@/lib/command-navigation"
import { useStore } from "@/lib/store"

const ACTION_OPTIONS = [{ value: "ALL", label: "Toutes" }, ...AUDIT_ACTION_FILTERS.filter(({ value }) => value !== "ALL")]

const ENTITY_OPTIONS = [
  { value: "ALL", label: "Tous" },
  { value: "invoice", label: "Factures" },
  { value: "quote", label: "Devis" },
  { value: "credit_note", label: "Avoirs" },
  { value: "payment", label: "Règlements" },
  { value: "document", label: "Documents partagés" },
  { value: "stock", label: "Stock" },
  { value: "ledger", label: "Livre des comptes" },
  { value: "client", label: "Clients" },
  { value: "service", label: "Services" },
  { value: "user", label: "Utilisateurs" },
  { value: "settings", label: "Paramètres" },
  { value: "system", label: "Système" },
]

const LOAD_ERROR = "Le journal d'audit n'a pas pu être chargé."

interface AuditData {
  /** Vue à laquelle ces événements correspondent. */
  key: string
  logs: AuditLogItem[]
  totalCount: number
}

export function AuditLogsPage() {
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [actionFilter, setActionFilter] = React.useState("ALL")
  const [entityFilter, setEntityFilter] = React.useState("ALL")
  const [order, setOrder] = React.useState<"recent" | "oldest">("recent")
  const [currentPage, setCurrentPage] = React.useState(1)
  const [bodyRef, pageSize] = useFittingRows({ row: 62, head: 10, fallback: AUDIT_PAGE_SIZE })
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const [openedLog, setOpenedLog] = React.useState<AuditLogItem | null>(null)
  const [isDetailsOpen, setIsDetailsOpen] = React.useState(false)

  const sortOrder = order === "oldest" ? ("asc" as const) : ("desc" as const)
  const cacheKey = auditCacheKey({ page: currentPage, size: pageSize, search: debouncedSearch, action: actionFilter, entity: entityFilter, order: sortOrder })
  const [data, setData] = React.useState<AuditData | null>(() => {
    const cached = useStore.getState().auditCache?.[cacheKey]
    return cached ? { key: cacheKey, logs: cached.logs as AuditLogItem[], totalCount: cached.totalCount } : null
  })
  const [loadError, setLoadError] = React.useState<string | null>(null)
  // Numéro de la dernière demande : une réponse lente ne remplace pas celle du filtre choisi ensuite.
  const requestIdRef = React.useRef(0)

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setActionFilter("ALL")
    setEntityFilter("ALL")
    setCurrentPage(1)
  }, [])
  useCommandFilter("audit", { setSearchQuery, resetFilters })

  React.useEffect(() => {
    setCurrentPage(1)
  }, [debouncedSearch])

  const load = React.useCallback(async () => {
    const requestId = ++requestIdRef.current
    const cached = useStore.getState().auditCache?.[cacheKey]
    // Le cache évite un écran vide ; la page est toujours relue, car chaque action ajoute un événement.
    if (cached) setData({ key: cacheKey, logs: cached.logs as AuditLogItem[], totalCount: cached.totalCount })
    try {
      const res = await getPaginatedAuditLogs(currentPage, pageSize, debouncedSearch, actionFilter, entityFilter, sortOrder)
      if (requestId !== requestIdRef.current) return
      if (!res.success || !res.data) {
        setLoadError(toUserMessage(res.error, LOAD_ERROR))
        return
      }
      setLoadError(null)
      setData({ key: cacheKey, logs: res.data.logs as AuditLogItem[], totalCount: res.data.totalCount })
      useStore.getState().setAuditCacheEntry(cacheKey, res.data.logs, res.data.totalCount)
    } catch {
      if (requestId === requestIdRef.current) setLoadError(LOAD_ERROR)
    }
  }, [cacheKey, currentPage, pageSize, debouncedSearch, actionFilter, entityFilter, sortOrder])

  React.useEffect(() => {
    void load()
  }, [load])

  const isCurrent = data?.key === cacheKey
  // Pendant un changement de page, les lignes précédentes restent affichées ; seule une recherche les remplace.
  const logs = data?.logs ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.ceil(totalCount / pageSize) || 1
  const isFiltered = searchQuery.trim() !== "" || actionFilter !== "ALL" || entityFilter !== "ALL"

  React.useEffect(() => {
    if (isCurrent && currentPage > totalPages) setCurrentPage(totalPages)
  }, [isCurrent, currentPage, totalPages])

  const filterGroups: ListFilterGroup[] = [
    {
      label: "Action",
      value: actionFilter,
      neutral: "ALL",
      options: ACTION_OPTIONS,
      onValueChange: (value) => {
        setActionFilter(value)
        setCurrentPage(1)
      },
    },
    {
      label: "Objet",
      value: entityFilter,
      neutral: "ALL",
      options: ENTITY_OPTIONS,
      onValueChange: (value) => {
        setEntityFilter(value)
        setCurrentPage(1)
      },
    },
  ]

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Journal d'audit"
        illustration="loupe"
        description="Qui a fait quoi, et quand. Aucune ligne ne peut être modifiée ni supprimée."
        actions={
          <Button variant="outline" onClick={() => setIsExportModalOpen(true)}>
            <Download /> Exporter
          </Button>
        }
      />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Personne, action, document ou date"
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
            tags={<ActiveFilterTags groups={filterGroups} />}
          >
            <ListFilter groups={filterGroups} />
            <SortSelect
              value={order}
              onValueChange={(value) => {
                setOrder(value)
                setCurrentPage(1)
              }}
              options={["recent", "oldest"]}
            />
          </ListToolbar>
        }
        pagination={{
          currentPage: Math.min(currentPage, totalPages),
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: totalCount,
          itemLabel: ["événement", "événements"],
        }}
      >
        {loadError && <ListLoadError message={loadError} onRetry={() => void load()} />}
        {data === null ? (
          !loadError && (
            <p role="status" className="py-16 text-center text-sm text-muted-foreground">
              Lecture du journal…
            </p>
          )
        ) : logs.length === 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ListEmptyState
              icon={ShieldCheck}
              illustration="loupe"
              title="Aucun événement"
              isFiltered={isFiltered}
              description="Les connexions, créations, modifications et suppressions apparaîtront ici."
              onReset={resetFilters}
            />
          </div>
        ) : (
          <AuditTable
            logs={logs}
            busy={!isCurrent && !loadError}
            onOpen={(log) => {
              setOpenedLog(log)
              setIsDetailsOpen(true)
            }}
          />
        )}
      </ListPanel>

      {/* L'événement reste en mémoire pendant la fermeture animée : la fiche ne se vide pas sous les yeux. */}
      <AuditEventDialog log={openedLog} open={isDetailsOpen} onOpenChange={setIsDetailsOpen} />

      <DataExportModal open={isExportModalOpen} onOpenChange={setIsExportModalOpen} defaultScope="audit" initialStatus={actionFilter} />
    </div>
  )
}
