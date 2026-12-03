"use client"

import { getPaginatedAuditLogs } from "@/app/actions/audit.actions"
import * as React from "react"
import { ShieldCheck, User, CloudDownload } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table"
import { DateCell, TruncatedTextCell } from "@workspace/ui/components/data-table"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SortSelect } from "@/components/features/common/SortSelect"
import { DataExportModal } from "@/components/features/export/DataExportModal"
import { SearchBar } from "@workspace/ui/components/search-bar"
import { Pagination } from "@workspace/ui/components/pagination-custom"
import { cn } from "@/lib/utils"
import {
  formatAuditAction,
  formatAuditEntity,
  formatAuditDetails,
  formatAuditDateTimeFr,
} from "@/lib/utils/auditFormatter"
import { toast } from "sonner"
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

export function AuditLogsPage() {
  const initialCacheKey = "1|10||ALL|ALL|desc"
  const [logs, setLogs] = React.useState<AuditLogItem[]>(() => {
    const cached = useStore.getState().auditCache?.[initialCacheKey]
    return (cached?.logs as AuditLogItem[]) || []
  })
  const [totalCount, setTotalCount] = React.useState<number>(() => {
    const cached = useStore.getState().auditCache?.[initialCacheKey]
    return cached?.totalCount ?? 0
  })
  const [isLoading, setIsLoading] = React.useState<boolean>(() => {
    const cached = useStore.getState().auditCache?.[initialCacheKey]
    return !(cached && Array.isArray(cached.logs))
  })
  const [searchQuery, setSearchQuery] = React.useState("")
  const [debouncedSearch, setDebouncedSearch] = React.useState("")
  const [actionFilter, setActionFilter] = React.useState<string>("ALL")
  const [entityFilter, setEntityFilter] = React.useState<string>("ALL")
  const [sortValue, setSortValue] = React.useState<string>("recent")
  const sortOrder: "desc" | "asc" = sortValue === "oldest" ? "asc" : "desc"
  const [currentPage, setCurrentPage] = React.useState(1)
  const [isExportModalOpen, setIsExportModalOpen] = React.useState(false)
  const itemsPerPage = 9

  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery)
      setCurrentPage(1)
    }, 200)
    return () => clearTimeout(timer)
  }, [searchQuery])

  React.useEffect(() => {
    const cacheKey = `${currentPage}|${itemsPerPage}|${debouncedSearch}|${actionFilter}|${entityFilter}|${sortOrder}`
    const cached = useStore.getState().auditCache?.[cacheKey]
    if (cached && Array.isArray(cached.logs)) {
      setLogs(cached.logs as AuditLogItem[])
      setTotalCount(cached.totalCount)
      setIsLoading(false)
      if (Date.now() - cached.fetchedAt < 30_000) {
        return
      }
    } else {
      setIsLoading(true)
    }

    const fetchLogs = async () => {
      try {
        const res = await getPaginatedAuditLogs(
          currentPage,
          itemsPerPage,
          debouncedSearch,
          actionFilter,
          entityFilter,
          sortOrder
        )

        if (!res.success) {
          if (res.error === "Unauthorized") {
            toast.error("Accès non autorisé ou session expirée pour le journal d'audit")
          } else {
            toast.error(res.error || "Erreur lors du chargement des logs")
          }
          return
        }

        if (res.data) {
          setLogs(res.data.logs as AuditLogItem[])
          setTotalCount(res.data.totalCount)
          useStore.getState().setAuditCacheEntry(cacheKey, res.data.logs, res.data.totalCount)
        }
      } catch (err) {
        console.error("[AuditLogsPage] Fetch error:", err)
        toast.error("Impossible de récupérer les logs d'audit")
      } finally {
        setIsLoading(false)
      }
    }

    void fetchLogs()
  }, [currentPage, itemsPerPage, debouncedSearch, actionFilter, entityFilter, sortOrder])

  const totalPages = Math.ceil(totalCount / itemsPerPage) || 1
  const safePage = Math.min(currentPage, Math.max(1, totalPages))

  React.useEffect(() => {
    if (currentPage > totalPages && totalPages > 0) {
      setCurrentPage(Math.max(1, totalPages));
    }
  }, [currentPage, totalPages]);
  const displayedLogs = logs

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Journal d'Audit"
          description="Traçabilité et conformité réglementaire des actions critiques du système"
          actions={
            <Button
              variant="outline"
              onClick={() => setIsExportModalOpen(true)}
              className="gap-2 cursor-pointer"
            >
              <CloudDownload className="w-4 h-4" />
              Export Excel
            </Button>
          }
        />
      </div>

      <div className="flex-1 min-h-0 flex flex-col overflow-hidden pb-1">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-xs flex flex-col flex-1 min-h-0 overflow-hidden">
          <div className="p-3.5 sm:p-4 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0">
            <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 w-full">
              <div className="relative flex-1 min-w-[240px]">
                <SearchBar
                  value={searchQuery}
                  onChange={(val) => {
                    setSearchQuery(val)
                    setCurrentPage(1)
                  }}
                  placeholder="Rechercher par utilisateur, action, entité ou détail..."
                  className="w-full"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <Select
                  value={actionFilter}
                  onValueChange={(val) => {
                    setActionFilter(val)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger className="w-full sm:w-[175px] h-10 rounded-xl text-xs bg-card border-border">
                    <SelectValue placeholder="Toutes les actions" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="ALL">Toutes les actions</SelectItem>
                    <SelectItem value="CREATE">Création</SelectItem>
                    <SelectItem value="UPDATE">Modification</SelectItem>
                    <SelectItem value="DELETE">Suppression</SelectItem>
                    <SelectItem value="SHARE">Partage</SelectItem>
                    <SelectItem value="LOGIN">Connexion</SelectItem>
                  </SelectContent>
                </Select>

                <Select
                  value={entityFilter}
                  onValueChange={(val) => {
                    setEntityFilter(val)
                    setCurrentPage(1)
                  }}
                >
                  <SelectTrigger className="w-full sm:w-[180px] h-10 rounded-xl text-xs bg-card border-border">
                    <SelectValue placeholder="Toutes les entités" />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="ALL">Toutes les entités</SelectItem>
                    <SelectItem value="invoice">Facture</SelectItem>
                    <SelectItem value="quote">Devis</SelectItem>
                    <SelectItem value="credit_note">Avoir</SelectItem>
                    <SelectItem value="payment">Règlement</SelectItem>
                    <SelectItem value="document">Document</SelectItem>
                    <SelectItem value="stock">Stock</SelectItem>
                    <SelectItem value="ledger">Livre des comptes</SelectItem>
                    <SelectItem value="client">Client</SelectItem>
                    <SelectItem value="service">Service</SelectItem>
                    <SelectItem value="user">Utilisateur / Auth</SelectItem>
                    <SelectItem value="settings">Paramètres</SelectItem>
                  </SelectContent>
                </Select>

                <SortSelect
                  value={sortValue}
                  onValueChange={(val) => {
                    setSortValue(val)
                    setCurrentPage(1)
                  }}
                  type="standard"
                />

                <div className="text-xs text-muted-foreground tabular-nums shrink-0 font-medium hidden sm:block">
                  {isLoading ? "Chargement..." : `${totalCount} événement(s)`}
                </div>
              </div>
            </div>
          </div>

          <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-[190px]">Date &amp; Heure</TableHead>
                  <TableHead className="w-[180px]">Utilisateur</TableHead>
                  <TableHead className="w-[150px]">Action</TableHead>
                  <TableHead className="w-[150px]">Entité</TableHead>
                  <TableHead>Détails de l&apos;événement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {displayedLogs.map((log) => {
                  const actionInfo = formatAuditAction(log.action)
                  const entityLabel = formatAuditEntity(log.entityType)
                  const detailsInfo = formatAuditDetails(log.details)

                  return (
                    <TableRow key={log.id}>
                      <DateCell>
                        {formatAuditDateTimeFr(log.createdAt)}
                      </DateCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          <span className="font-medium text-sm truncate">
                            {log.userName || "Système"}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            actionInfo.variant === "destructive"
                              ? "destructive"
                              : actionInfo.variant === "success" ||
                                actionInfo.variant === "info" ||
                                actionInfo.variant === "default" ||
                                actionInfo.variant === "warning"
                              ? "default"
                              : "secondary"
                          }
                          className={cn(
                            "text-[11px] font-semibold",
                            actionInfo.variant === "success" && "bg-emerald-600 hover:bg-emerald-600 text-white",
                            actionInfo.variant === "info" && "bg-blue-600 hover:bg-blue-600 text-white",
                            actionInfo.variant === "warning" && "bg-amber-600 hover:bg-amber-600 text-white",
                            actionInfo.variant === "default" && "bg-indigo-600 hover:bg-indigo-600 text-white"
                          )}
                        >
                          {actionInfo.label}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-sm font-medium text-foreground whitespace-nowrap">
                        {entityLabel}
                      </TableCell>
                      <TruncatedTextCell
                        className="max-w-xl text-foreground/90"
                        title={detailsInfo.humanText}
                      >
                        {detailsInfo.humanText}
                      </TruncatedTextCell>
                    </TableRow>
                  )
                })}
                {displayedLogs.length === 0 && !isLoading && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                      {searchQuery || actionFilter !== "ALL" || entityFilter !== "ALL"
                        ? "Aucun événement ne correspond à vos critères de filtrage."
                        : "Aucun journal d'audit disponible."}
                    </TableCell>
                  </TableRow>
                )}
                {isLoading && (
                  <TableRow>
                    <TableCell colSpan={5} className="text-center py-12 text-muted-foreground">
                      Chargement des événements d&apos;audit...
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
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

      <DataExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        initialEntity="audit"
      />
    </div>
  )
}
