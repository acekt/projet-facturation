"use client"

import * as React from "react"
import { AlertCircle, DownloadCloud, FileText, ShieldCheck, Zap } from "lucide-react"
import { getPaginatedAuditLogs } from "@/app/actions/audit.actions"
import {
  DataTable,
  DataTableHead,
  DataTableBody,
  DataTableRow,
  DataTableHeaderCell,
  DataTableCell,
  DateCell,
} from "@workspace/ui/components/data-table"
import { StatusBadge, type StatusBadgeVariant } from "@workspace/ui/components/status-badge"
import { Button } from "@workspace/ui/components/button"
import { PageHeader } from "@/components/features/common/PageHeader"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { SortSelect } from "@/components/features/common/SortSelect"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import {
  formatAuditAction,
  formatAuditAuthor,
  formatAuditEntity,
  formatAuditDetails,
  formatAuditDateTimeFr,
  type FormattedAuditLog,
} from "@/lib/utils/auditFormatter"
import { toUserMessage } from "@/lib/utils/action-error"
import { AUDIT_ACTION_FILTERS, AUDIT_PAGE_SIZE, auditCacheKey } from "@/lib/utils/audit-view"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useCommandFilter } from "@/lib/command-navigation"
import { useStore } from "@/lib/store"

export interface AuditLogItem {
  id: string
  userId?: string
  userName?: string
  action: string
  entityType: string
  entityId?: string
  details?: string
  createdAt: string
  tenant_id?: string
}

const ENTITY_OPTIONS = [
  { value: "ALL", label: "Tous les objets" },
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

const BADGE_VARIANT: Record<FormattedAuditLog["actionVariant"], StatusBadgeVariant> = {
  success: "success",
  info: "quote-sent",
  default: "quote-pending",
  warning: "warning",
  destructive: "danger",
  secondary: "neutral",
  outline: "neutral",
}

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
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)

  const sortOrder = order === "oldest" ? ("asc" as const) : ("desc" as const)
  const cacheKey = auditCacheKey({ page: currentPage, search: debouncedSearch, action: actionFilter, entity: entityFilter, order: sortOrder })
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
      const res = await getPaginatedAuditLogs(currentPage, AUDIT_PAGE_SIZE, debouncedSearch, actionFilter, entityFilter, sortOrder)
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
  }, [cacheKey, currentPage, debouncedSearch, actionFilter, entityFilter, sortOrder])

  React.useEffect(() => {
    void load()
  }, [load])

  const isCurrent = data?.key === cacheKey
  // Pendant un changement de page, les lignes précédentes restent affichées ; seule une recherche les remplace.
  const logs = data?.logs ?? []
  const totalCount = data?.totalCount ?? 0
  const totalPages = Math.ceil(totalCount / AUDIT_PAGE_SIZE) || 1
  const isFiltered = searchQuery.trim() !== "" || actionFilter !== "ALL" || entityFilter !== "ALL"

  React.useEffect(() => {
    if (isCurrent && currentPage > totalPages) setCurrentPage(totalPages)
  }, [isCurrent, currentPage, totalPages])

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Journal d'audit"
          description="Qui a fait quoi, et quand. Ces événements ne peuvent être ni modifiés ni supprimés."
          actions={
            <Button variant="outline" onClick={() => setIsExportModalOpen(true)} className="gap-2 hidden sm:flex cursor-pointer">
              <DownloadCloud className="w-4 h-4" /> Export Excel
            </Button>
          }
        />
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (personne, action, document, date)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par action"
              icon={Zap}
              className="w-[180px]"
              value={actionFilter}
              onValueChange={(value) => {
                setActionFilter(value)
                setCurrentPage(1)
              }}
              options={AUDIT_ACTION_FILTERS}
            />
            <FilterSelect
              label="Filtrer par objet"
              icon={FileText}
              className="w-[190px]"
              value={entityFilter}
              onValueChange={(value) => {
                setEntityFilter(value)
                setCurrentPage(1)
              }}
              options={ENTITY_OPTIONS}
            />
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
        {loadError && (
          <div role="alert" className="flex flex-wrap items-center gap-3 border-b border-destructive/20 bg-destructive/5 px-4 py-2.5 text-sm text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="flex-1">{loadError}</span>
            <Button variant="outline" size="sm" className="cursor-pointer text-foreground" onClick={() => void load()}>
              Réessayer
            </Button>
          </div>
        )}
        {data === null ? (
          !loadError && (
            <p role="status" className="py-16 text-center text-sm text-muted-foreground">
              Chargement du journal…
            </p>
          )
        ) : logs.length === 0 ? (
          <ListEmptyState
            icon={ShieldCheck}
            title="Aucun événement"
            isFiltered={isFiltered}
            description="Les connexions, créations, modifications et suppressions apparaîtront ici."
            onReset={resetFilters}
          />
        ) : (
          <DataTable aria-busy={!isCurrent && !loadError}>
            <DataTableHead>
              <DataTableRow className="hover:bg-transparent">
                <DataTableHeaderCell>Date et heure</DataTableHeaderCell>
                <DataTableHeaderCell>Utilisateur</DataTableHeaderCell>
                <DataTableHeaderCell>Action</DataTableHeaderCell>
                <DataTableHeaderCell>Objet</DataTableHeaderCell>
                <DataTableHeaderCell>Détail</DataTableHeaderCell>
              </DataTableRow>
            </DataTableHead>
            <DataTableBody>
              {logs.map((log) => {
                const action = formatAuditAction(log.action)
                const details = formatAuditDetails(log.details).humanText
                return (
                  <DataTableRow key={log.id}>
                    <DateCell>{formatAuditDateTimeFr(log.createdAt)}</DateCell>
                    <DataTableCell className="whitespace-nowrap">{formatAuditAuthor(log.userName)}</DataTableCell>
                    <DataTableCell>
                      <StatusBadge variant={BADGE_VARIANT[action.variant]} label={action.label} />
                    </DataTableCell>
                    <DataTableCell className="whitespace-nowrap font-normal">{formatAuditEntity(log.entityType)}</DataTableCell>
                    <DataTableCell className="w-full min-w-[260px] font-normal" title={details}>
                      <div className="line-clamp-2 break-words">{details}</div>
                    </DataTableCell>
                  </DataTableRow>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>

      <DataExportModal open={isExportModalOpen} onOpenChange={setIsExportModalOpen} defaultScope="audit" initialStatus={actionFilter} />
    </div>
  )
}
