"use client"

import * as React from "react"
import {
  AlertTriangle,
  Bell,
  BellRing,
  Check,
  CheckCheck,
  FileWarning,
  MailOpen,
  PackageX,
  RefreshCcw,
  Undo2,
  type LucideIcon,
} from "lucide-react"
import { useStore, type Invoice } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { cn, formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils"
import {
  getCreditNoteRefundAmount,
  getInvoiceNetRemaining,
  getTotalRefundDue,
  isCreditNoteRefundDue,
  isInvoicePendingPayment,
} from "@/lib/utils/counters"
import { dispatchCommandNavigation, useCommandFilter } from "@/lib/command-navigation"
import { displayDocumentNumber, stripTechnicalSuffix } from "@/lib/utils/document-number"
import { formatStockQuantity, getStockItemName, getStockLevel, getStockQuantity, getStockThreshold } from "@/lib/utils/stock-item"
import { matchesSearch } from "@/lib/utils/text"
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value"
import { PageHeader } from "@/components/features/common/PageHeader"
import { StatTile } from "@/components/features/common/StatTile"
import { FilterSelect, ListEmptyState, ListPanel, ListToolbar } from "@/components/features/common/ListPanel"
import { Button } from "@workspace/ui/components/button"
import { StatusBadge } from "@workspace/ui/components/status-badge"

type AlertCategory = "overdue" | "stock" | "credit-notes"
export type NotificationCategory = "all" | AlertCategory
type ReadFilter = "all" | "unread" | "read"

export interface ActiveNotificationItem {
  id: string
  category: AlertCategory
  subType?: "out_of_stock" | "low_stock"
  title: string
  code: string
  clientOrDetail: string
  dateLabel: string
  amount?: number
  stockBadge?: string
  targetPage: string
  targetSearch: string
  targetFilter: string
}

const ITEMS_PER_PAGE = 9

const daysBetween = (fromIso: string, toIso: string) =>
  Math.round((Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso.slice(0, 10)}T00:00:00Z`)) / 86_400_000)

export function buildActiveNotifications(params: {
  invoices: Invoice[]
  creditNotes: any[]
  services: any[]
  stockCatalog: any[]
  lowStockAlerts: any[]
}): {
  allNotifications: ActiveNotificationItem[]
  overdueInvoices: Invoice[]
  outOfStockItems: any[]
  lowStockItems: any[]
  openCreditNotes: any[]
  totalOverdueAmount: number
  totalOpenCreditNotesAmount: number
} {
  const { invoices = [], creditNotes = [], services = [], stockCatalog = [], lowStockAlerts = [] } = params
  const todayStr = getLocalTodayIso()

  // 1. Factures en retard, la plus ancienne échéance d'abord
  const overdueInvoices = (invoices || [])
    .filter((inv: Invoice) => {
      if (!isInvoicePendingPayment(inv, creditNotes || [])) return false
      if ((inv.status || "").toUpperCase() === "OVERDUE") return true
      return Boolean(inv.dueDate && inv.dueDate < todayStr)
    })
    .sort((a, b) => String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999")))

  // 2. Alertes de stock (rupture et stock faible)
  const trackedSource =
    stockCatalog && stockCatalog.length > 0
      ? stockCatalog
      : lowStockAlerts && lowStockAlerts.length > 0
        ? lowStockAlerts
        : (services || []).filter((s: any) => Boolean(s.trackStock) && !s.deletedAt)
  const outOfStockItems = trackedSource.filter((item) => getStockLevel(item) === "out_of_stock")
  const lowStockItems = trackedSource.filter((item) => getStockLevel(item) === "low_stock")

  // 3. Avoirs à rembourser : seulement ceux dont la facture est en trop-perçu (mission 09, lot 1).
  //    Un avoir sur une facture non soldée est imputé sur la créance : rien à rembourser.
  const openCreditNotes = (creditNotes || []).filter((cn) => isCreditNoteRefundDue(cn, invoices || [], creditNotes || []))

  const allNotifications: ActiveNotificationItem[] = []
  let totalOverdueAmount = 0

  for (const inv of overdueInvoices) {
    const netDue = getInvoiceNetRemaining(inv, creditNotes)
    totalOverdueAmount += netDue
    const code = displayDocumentNumber(inv.number)
    const client = inv.clientName || "Client"
    const late = inv.dueDate ? daysBetween(inv.dueDate, todayStr) : 0
    allNotifications.push({
      id: `notif-inv-${inv.id}`,
      category: "overdue",
      title: `${code} — ${client}`,
      code,
      clientOrDetail: client,
      dateLabel: inv.dueDate
        ? `Échéance le ${formatDate(inv.dueDate)}${late > 0 ? `, en retard de ${late} jour${late > 1 ? "s" : ""}` : ""}`
        : "Facture en retard",
      amount: netDue,
      targetPage: "invoices",
      targetSearch: stripTechnicalSuffix(inv.number) || inv.clientName || "",
      targetFilter: "overdue",
    })
  }

  for (const item of [...outOfStockItems, ...lowStockItems]) {
    const title = getStockItemName(item)
    const isOut = getStockLevel(item) === "out_of_stock"
    const quantity = getStockQuantity(item)
    allNotifications.push({
      id: `notif-stock-${isOut ? "out" : "low"}-${item.id}`,
      category: "stock",
      subType: isOut ? "out_of_stock" : "low_stock",
      title,
      code: title,
      clientOrDetail: isOut ? "En rupture" : "Stock faible",
      dateLabel: `Reste ${formatStockQuantity(quantity, item.unit)}, seuil d'alerte : ${getStockThreshold(item)}`,
      stockBadge: isOut ? "En rupture" : "Stock faible",
      targetPage: "stock",
      targetSearch: title,
      targetFilter: isOut ? "out_of_stock" : "low_stock",
    })
  }

  for (const cn of openCreditNotes) {
    const code = displayDocumentNumber(cn.number)
    const client = cn.clientName || "Client"
    allNotifications.push({
      id: `notif-cn-${cn.id}`,
      category: "credit-notes",
      title: `${code} — ${client}`,
      code,
      clientOrDetail: client,
      dateLabel: `Avoir émis le ${cn.date ? formatDate(cn.date) : "—"}`,
      // La somme à rendre au client, plafonnée à ce qu'il a payé en trop : pas le montant de l'avoir.
      amount: getCreditNoteRefundAmount(cn, invoices || [], creditNotes || []),
      targetPage: "credit-notes",
      targetSearch: stripTechnicalSuffix(cn.number) || cn.clientName || "",
      targetFilter: "open",
    })
  }

  return {
    allNotifications,
    overdueInvoices,
    outOfStockItems,
    lowStockItems,
    openCreditNotes,
    totalOverdueAmount,
    totalOpenCreditNotesAmount: getTotalRefundDue(invoices || [], creditNotes || []),
  }
}

const TONE_DANGER = "bg-red-500/10 text-red-600 dark:text-red-400"
const TONE_WARNING = "bg-amber-500/10 text-amber-600 dark:text-amber-400"
const TONE_PRIMARY = "bg-primary/10 text-primary"

function describeKind(item: ActiveNotificationItem): { icon: LucideIcon; tone: string; action: string } {
  if (item.category === "overdue") return { icon: FileWarning, tone: TONE_DANGER, action: "Voir la facture" }
  if (item.category === "credit-notes") return { icon: Undo2, tone: TONE_PRIMARY, action: "Voir l'avoir" }
  return item.subType === "out_of_stock"
    ? { icon: PackageX, tone: TONE_DANGER, action: "Voir le stock" }
    : { icon: AlertTriangle, tone: TONE_WARNING, action: "Voir le stock" }
}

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
      else if (["all", "overdue", "stock", "credit-notes"].includes(status)) setCategory(status as NotificationCategory)
    },
    resetFilters,
  })

  React.useEffect(() => {
    setCurrentPage(1)
  }, [searchQuery])

  const { allNotifications, overdueInvoices, outOfStockItems, lowStockItems, openCreditNotes, totalOverdueAmount, totalOpenCreditNotesAmount } =
    React.useMemo(
      () => buildActiveNotifications({ invoices, creditNotes, services, stockCatalog, lowStockAlerts }),
      [invoices, creditNotes, services, stockCatalog, lowStockAlerts]
    )

  const readSet = React.useMemo(() => new Set(readNotificationIds || []), [readNotificationIds])
  const total = allNotifications.length
  const unreadCount = allNotifications.filter((n) => !readSet.has(n.id)).length
  const stockCount = outOfStockItems.length + lowStockItems.length

  // Chaque liste compte ce que son choix afficherait, l'autre filtre restant en place.
  const inReadFilter = (id: string) => readFilter === "all" || (readFilter === "read") === readSet.has(id)
  const inCategory = (item: ActiveNotificationItem) => category === "all" || item.category === category
  const countCategory = (value: NotificationCategory) =>
    allNotifications.filter((n) => inReadFilter(n.id) && (value === "all" || n.category === value)).length
  const countRead = (value: ReadFilter) =>
    allNotifications.filter((n) => inCategory(n) && (value === "all" || (value === "read") === readSet.has(n.id))).length

  const filtered = allNotifications.filter(
    (item) => inReadFilter(item.id) && inCategory(item) && matchesSearch(debouncedSearch, item.title, item.clientOrDetail, item.dateLabel)
  )
  const totalPages = Math.ceil(filtered.length / ITEMS_PER_PAGE) || 1
  const safePage = Math.min(currentPage, totalPages)
  const visible = filtered.slice((safePage - 1) * ITEMS_PER_PAGE, safePage * ITEMS_PER_PAGE)
  const isFiltered = searchQuery.trim() !== "" || category !== "all" || readFilter !== "all"

  const openTarget = (item: ActiveNotificationItem) => {
    markNotificationRead(item.id)
    dispatchCommandNavigation(onNavigate, item.targetPage, item.targetSearch, item.targetFilter)
  }

  return (
    <div className="flex flex-col h-full overflow-hidden gap-4">
      <div className="shrink-0 bg-background z-10">
        <PageHeader
          title="Notifications"
          description="Factures en retard, articles à réapprovisionner et avoirs à rembourser"
          actions={
            <>
              <Button
                variant="outline"
                disabled={unreadCount === total}
                onClick={resetNotificationsReadState}
                className="gap-2 cursor-pointer"
              >
                <BellRing className="w-4 h-4" /> Tout marquer comme non lu
              </Button>
              <Button
                disabled={unreadCount === 0}
                onClick={() => markAllNotificationsRead(allNotifications.map((n) => n.id))}
                className="gap-2 cursor-pointer"
              >
                <CheckCheck className="w-4 h-4" /> Tout marquer comme lu
              </Button>
            </>
          }
        />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 shrink-0">
        <StatTile
          label="Alertes en cours"
          icon={Bell}
          value={total}
          hint={unreadCount === 0 ? "Toutes lues" : `${unreadCount} non lue${unreadCount > 1 ? "s" : ""}`}
        />
        <StatTile
          label="Factures en retard"
          icon={FileWarning}
          value={overdueInvoices.length}
          hint={`${formatCurrency(totalOverdueAmount)} à encaisser`}
          tone={overdueInvoices.length > 0 ? "danger" : "default"}
        />
        <StatTile
          label="Alertes de stock"
          icon={AlertTriangle}
          value={stockCount}
          hint={`${outOfStockItems.length} en rupture, ${lowStockItems.length} en stock faible`}
          tone={stockCount > 0 ? "warning" : "default"}
        />
        <StatTile
          label="Avoirs à rembourser"
          icon={RefreshCcw}
          value={openCreditNotes.length}
          hint={`${formatCurrency(totalOpenCreditNotesAmount)} à rendre`}
          tone={openCreditNotes.length > 0 ? "primary" : "default"}
        />
      </div>

      <ListPanel
        toolbar={
          <ListToolbar
            searchPlaceholder="Rechercher (document, client, article)..."
            searchValue={searchQuery}
            onSearchChange={setSearchQuery}
            isFiltered={isFiltered}
            onReset={resetFilters}
          >
            <FilterSelect
              label="Filtrer par type d'alerte"
              className="w-[205px]"
              value={category}
              onValueChange={(value) => {
                setCategory(value as NotificationCategory)
                setCurrentPage(1)
              }}
              options={[
                { value: "all", label: "Tous les types", count: countCategory("all") },
                { value: "overdue", label: "Factures en retard", count: countCategory("overdue") },
                { value: "stock", label: "Alertes de stock", count: countCategory("stock") },
                { value: "credit-notes", label: "Avoirs à rembourser", count: countCategory("credit-notes") },
              ]}
            />
            <FilterSelect
              label="Filtrer par état de lecture"
              icon={MailOpen}
              className="w-[210px]"
              value={readFilter}
              onValueChange={(value) => {
                setReadFilter(value as ReadFilter)
                setCurrentPage(1)
              }}
              options={[
                { value: "all", label: "Lues et non lues", count: countRead("all") },
                { value: "unread", label: "Non lues", count: countRead("unread") },
                { value: "read", label: "Lues", count: countRead("read") },
              ]}
            />
          </ListToolbar>
        }
        pagination={{
          currentPage: safePage,
          totalPages,
          onPageChange: setCurrentPage,
          totalItems: filtered.length,
          itemLabel: ["alerte", "alertes"],
        }}
      >
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {!isDataLoaded && total === 0 ? (
            <p role="status" className="py-16 text-center text-sm text-muted-foreground">
              Chargement des alertes…
            </p>
          ) : visible.length === 0 ? (
            <ListEmptyState
              icon={Check}
              title={isFiltered ? "Aucune alerte" : "Rien à signaler"}
              isFiltered={isFiltered}
              description="Aucune facture en retard, aucun article à réapprovisionner, aucun avoir à rembourser."
              onReset={resetFilters}
            />
          ) : (
            <ul className="divide-y divide-border/70">
              {visible.map((item) => {
                const isRead = readSet.has(item.id)
                const { icon: Icon, tone, action } = describeKind(item)
                return (
                  <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4 py-3 hover:bg-secondary/40 transition-colors">
                    <div className="flex items-center gap-3 min-w-0 flex-1 basis-[300px]">
                      <span
                        aria-hidden="true"
                        className={cn("w-2 h-2 rounded-full shrink-0", isRead ? "bg-transparent" : "bg-primary")}
                      />
                      <span className={cn("w-9 h-9 rounded-xl shrink-0 flex items-center justify-center", tone)}>
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className={cn("text-sm text-foreground truncate", isRead ? "font-medium" : "font-bold")} title={item.title}>
                          {item.title}
                          {!isRead && <span className="sr-only"> (non lue)</span>}
                        </p>
                        <p className="text-xs text-muted-foreground">{item.dateLabel}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 ml-auto">
                      {item.amount !== undefined && (
                        <span className="text-sm font-bold tabular-nums whitespace-nowrap text-foreground">{formatCurrency(item.amount)}</span>
                      )}
                      {item.stockBadge && (
                        <StatusBadge variant={item.subType === "out_of_stock" ? "danger" : "warning"} label={item.stockBadge} />
                      )}
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => toggleNotificationRead(item.id)}
                        aria-label={`${isRead ? "Marquer non lue" : "Marquer lue"} : ${item.title}`}
                        className="text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {isRead ? "Marquer non lue" : "Marquer lue"}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => openTarget(item)}
                        aria-label={`${action} : ${item.title}`}
                        className="cursor-pointer"
                      >
                        {action}
                      </Button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </ListPanel>
    </div>
  )
}
