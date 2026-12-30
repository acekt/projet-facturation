"use client"

import * as React from "react"
import { Bell, BellRing, Check, CheckCheck, ChevronRight, ClockAlert, Mail, MailOpen, Package, Undo2 } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { Button } from "@workspace/ui/components/button"
import { ActionsCell, AmountCell, DataTable, DataTableBody, DataTableRow } from "@workspace/ui/components/data-table"
import { FilterCards } from "@workspace/ui/components/filter-cards"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { PageHeader } from "@/components/features/common/PageHeader"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { STOCK_LOOK } from "@/components/features/common/StockLevel"
import { dispatchCommandNavigation, useCommandFilter } from "@/lib/command-navigation"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { useFittingRows } from "@/lib/hooks/useFittingRows"
import { useStore } from "@/lib/store"
import { cn, formatCurrency } from "@/lib/utils"
import { alertDetail, alertLook, buildActiveNotifications, type ActiveNotificationItem, type AlertCategory } from "@/lib/utils/active-notifications"
import { plural } from "@/lib/utils/french"
import { notificationsHeadline } from "@/lib/utils/list-headlines"
import { matchesSearch } from "@/lib/utils/text"

type NotificationCategory = "all" | AlertCategory
type ReadFilter = "all" | "unread" | "read"

const CATEGORIES: readonly NotificationCategory[] = ["all", "overdue", "stock", "credit-notes"]

/** Titres de colonnes lus sans se voir : la ligne parle d'elle-même. */
const COLUMNS = ["Alerte", "Montant ou niveau", "Actions"]

interface NotificationsPageProps {
  onNavigate?: (page: string) => void
}

export function NotificationsPage({ onNavigate }: NotificationsPageProps) {
  const {
    invoices,
    creditNotes,
    services,
    stockCatalog,
    lowStockAlerts,
    refreshStockData,
    readNotificationIds,
    markNotificationRead,
    toggleNotificationRead,
    markAllNotificationsRead,
    resetNotificationsReadState,
    isDataLoaded,
  } = useStore(
    useShallow((state) => ({
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      services: state.services,
      stockCatalog: state.stockCatalog,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
      readNotificationIds: state.readNotificationIds,
      markNotificationRead: state.markNotificationRead,
      toggleNotificationRead: state.toggleNotificationRead,
      markAllNotificationsRead: state.markAllNotificationsRead,
      resetNotificationsReadState: state.resetNotificationsReadState,
      isDataLoaded: state.isDataLoaded,
    }))
  )

  const [category, setCategory] = React.useState<NotificationCategory>("all")
  const [readFilter, setReadFilter] = React.useState<ReadFilter>("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const debouncedSearch = useDebouncedValue(searchQuery, 200)
  const [currentPage, setCurrentPage] = React.useState(1)
  const [bodyRef, rowsPerPage] = useFittingRows({ row: 62, head: 10, fallback: 9 })

  React.useEffect(() => {
    void refreshStockData?.(false)
  }, [refreshStockData])

  const resetFilters = React.useCallback(() => {
    setSearchQuery("")
    setCategory("all")
    setReadFilter("all")
    setCurrentPage(1)
  }, [])

  useCommandFilter("notifications", {
    setSearchQuery,
    setStatusFilter: (status) => {
      if (status === "unread") setReadFilter("unread")
      else if (CATEGORIES.includes(status as NotificationCategory)) setCategory(status as NotificationCategory)
    },
    resetFilters,
  })

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  const { allNotifications, overdueInvoices, outOfStockItems, openCreditNotes, totalOverdueAmount, totalOpenCreditNotesAmount } =
    React.useMemo(
      () => buildActiveNotifications({ invoices, creditNotes, services, stockCatalog, lowStockAlerts }),
      [invoices, creditNotes, services, stockCatalog, lowStockAlerts]
    )

  const readSet = React.useMemo(() => new Set(readNotificationIds || []), [readNotificationIds])
  const total = allNotifications.length
  const unreadCount = allNotifications.filter((n) => !readSet.has(n.id)).length

  // Chaque filtre compte ce que son choix afficherait, l'autre restant en place.
  const inReadFilter = (id: string, filter = readFilter) => filter === "all" || (filter === "read") === readSet.has(id)
  const inCategory = (item: ActiveNotificationItem, filter = category) => filter === "all" || item.category === filter
  const countCategory = (value: NotificationCategory) => allNotifications.filter((n) => inReadFilter(n.id) && inCategory(n, value)).length
  const countRead = (value: ReadFilter) => allNotifications.filter((n) => inCategory(n) && inReadFilter(n.id, value)).length

  const filtered = allNotifications.filter(
    (item) => inReadFilter(item.id) && inCategory(item) && matchesSearch(debouncedSearch, item.name, item.code, item.detail)
  )
  const totalPages = Math.ceil(filtered.length / rowsPerPage) || 1
  const safePage = Math.min(currentPage, totalPages)
  const visible = filtered.slice((safePage - 1) * rowsPerPage, safePage * rowsPerPage)
  const isFiltered = searchQuery.trim() !== "" || category !== "all" || readFilter !== "all"

  const openTarget = (item: ActiveNotificationItem) => {
    markNotificationRead(item.id)
    dispatchCommandNavigation(onNavigate, item.targetPage, item.targetSearch, item.targetFilter)
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <PageHeader
        className="shrink-0"
        title="Notifications"
        illustration="cloche"
        description={!isDataLoaded && total === 0 ? "Lecture des alertes…" : notificationsHeadline({ total, unread: unreadCount })}
        actions={
          total > 0 &&
          (unreadCount > 0 ? (
            <Button variant="outline" onClick={() => markAllNotificationsRead(allNotifications.map((n) => n.id))}>
              <CheckCheck /> Tout marquer comme lu
            </Button>
          ) : (
            <Button variant="outline" onClick={resetNotificationsReadState}>
              <BellRing /> Tout marquer comme non lu
            </Button>
          ))
        }
      />

      <FilterCards
        label="Type d'alerte"
        value={category}
        onValueChange={(value) => {
          setCategory(value as NotificationCategory)
          setCurrentPage(1)
        }}
        options={[
          { value: "all", label: "Toutes", hint: unreadCount > 0 ? `${unreadCount} non lue${plural(unreadCount)}` : "Rien de nouveau", count: countCategory("all"), icon: Bell, tone: "nuit" },
          { value: "overdue", label: "Factures en retard", hint: overdueInvoices.length > 0 ? formatCurrency(totalOverdueAmount) : "Aucun retard", count: countCategory("overdue"), icon: ClockAlert, tone: "corail" },
          { value: "stock", label: "Stock", hint: outOfStockItems.length > 0 ? `${outOfStockItems.length} en rupture` : "Aucune rupture", count: countCategory("stock"), icon: Package, tone: "ambre" },
          { value: "credit-notes", label: "Avoirs à rembourser", hint: openCreditNotes.length > 0 ? formatCurrency(totalOpenCreditNotesAmount) : "Rien à rendre", count: countCategory("credit-notes"), icon: Undo2, tone: "violet" },
        ]}
      />

      <ListPanel
        bodyRef={bodyRef}
        toolbar={
          <ListToolbar
            searchPlaceholder="Client, document ou article"
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <SegmentedControl
              label="État de lecture"
              value={readFilter}
              onChange={(value) => {
                setReadFilter(value)
                setCurrentPage(1)
              }}
              className="shrink-0 flex-nowrap"
              options={(["all", "unread", "read"] as const).map((value) => ({
                value,
                label: (
                  <>
                    {value === "all" ? "Toutes" : value === "unread" ? "Non lues" : "Lues"}
                    <span className="font-medium text-muted-foreground tabular-nums">{countRead(value)}</span>
                  </>
                ),
              }))}
            />
          </ListToolbar>
        }
        pagination={
          filtered.length > 0
            ? { currentPage: safePage, totalPages, onPageChange: setCurrentPage, totalItems: filtered.length, itemLabel: ["alerte", "alertes"] }
            : undefined
        }
      >
        {!isDataLoaded && total === 0 ? (
          <p role="status" className="py-16 text-center text-sm text-muted-foreground">
            Lecture des alertes…
          </p>
        ) : visible.length === 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <ListEmptyState
              icon={Check}
              illustration="bouclier"
              title={isFiltered ? "Aucune alerte" : "Rien à signaler"}
              isFiltered={isFiltered}
              description="Aucune facture en retard, aucun article à réapprovisionner, aucun avoir à rembourser."
              onReset={resetFilters}
            />
          </div>
        ) : (
          <DataTable variant="list" aria-label="Alertes">
            <thead>
              <tr>
                {COLUMNS.map((title) => (
                  <th key={title} scope="col" className="h-0 p-0">
                    <span className="sr-only">{title}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {visible.map((item) => {
                const isRead = readSet.has(item.id)
                const { icon, tone, action } = alertLook(item)
                const level = item.subType && STOCK_LOOK[item.subType]
                const toggleLabel = isRead ? "Marquer comme non lue" : "Marquer comme lue"
                return (
                  <DataTableRow key={item.id} data-entity-id={item.id}>
                    <LeadCell
                      media={
                        <span className="relative shrink-0">
                          <IconBubble icon={icon} tone={tone} className="size-10" />
                          {!isRead && <span aria-hidden="true" className="absolute -top-1 -right-1 size-3.5 rounded-full border-[3px] border-card bg-primary" />}
                        </span>
                      }
                      title={
                        <span className={cn(isRead && "font-medium")}>
                          <span className="sr-only">{action}&nbsp;: </span>
                          {item.name}
                          {!isRead && <span className="sr-only"> (non lue)</span>}
                        </span>
                      }
                      titleText={item.name}
                      subtitle={alertDetail(item)}
                      onOpen={() => openTarget(item)}
                    />
                    <AmountCell className="py-1">
                      {item.amount !== undefined ? formatCurrency(item.amount) : level && <StatusPill tone={level.tone} icon={level.icon}>{level.label}</StatusPill>}
                    </AmountCell>
                    <ActionsCell className="pr-3 pl-1">
                      <span className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          title={toggleLabel}
                          aria-label={`${toggleLabel} : ${item.name}`}
                          onClick={() => toggleNotificationRead(item.id)}
                        >
                          {isRead ? <Mail /> : <MailOpen />}
                        </Button>
                        <span aria-hidden="true" className="inline-flex w-[128px] items-center justify-end gap-1 text-sm font-semibold text-primary @max-[719px]/tableau:w-auto">
                          <span className="@max-[719px]/tableau:hidden">{action}</span>
                          <ChevronRight className="size-4" />
                        </span>
                      </span>
                    </ActionsCell>
                  </DataTableRow>
                )
              })}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>
    </div>
  )
}
