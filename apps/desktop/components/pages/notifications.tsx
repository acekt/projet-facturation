"use client"

import * as React from "react"
import {
  Bell,
  CheckCheck,
  RotateCcw,
  Search,
  FileWarning,
  PackageX,
  AlertTriangle,
  RefreshCcw,
  CheckCircle2,
  ArrowUpRight,
  Eye,
  Filter,
} from "lucide-react"
import { useStore, type Invoice } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { formatCurrency, formatDate, getLocalTodayIso } from "@/lib/utils"
import { isInvoicePendingPayment, isCreditNoteRefundDue, getInvoiceNetRemaining } from "@/lib/utils/counters"
import { dispatchCommandNavigation, useCommandFilter } from "@/lib/command-navigation"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Button } from "@workspace/ui/components/button"
import { Badge } from "@workspace/ui/components/badge"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"

export type NotificationCategory = "all" | "overdue" | "stock" | "credit-notes" | "unread"

export interface ActiveNotificationItem {
  id: string
  category: "overdue" | "stock" | "credit-notes"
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

export function getShortStockTitle(item: { name?: string; stockItemName?: string | null }): string {
  if (item.stockItemName && item.stockItemName.trim() !== "") {
    return item.stockItemName.trim()
  }
  const cleaned = (item.name || "")
    .trim()
    .replace(
      /^(achat\s+et\s+installation\s+d['’]|achat\s+et\s+installation\s+de\s+|achat\s+d['’]|achat\s+de\s+|achat\s+|fourniture\s+et\s+pose\s+d['’]|fourniture\s+et\s+pose\s+de\s+|fourniture\s+d['’]|fourniture\s+de\s+|vente\s+d['’]|vente\s+de\s+)/i,
      ""
    )
    .trim()
  if (!cleaned) return item.name || "Article"
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
}

export function cleanNotificationDocNumber(num?: string | null): string {
  if (!num) return ""
  return num.replace(/-[0-9A-Fa-f]{4}$/i, "")
}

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

  // 1. Factures en retard
  const overdueInvoices = (invoices || []).filter((inv: Invoice) => {
    if (inv.deletedAt) return false
    const st = (inv.status || "").toUpperCase()
    if (["DRAFT", "BROUILLON", "CANCELLED", "ANNULEE", "PAID", "PAYEE"].includes(st)) return false
    if (!isInvoicePendingPayment(inv, creditNotes || [])) return false
    if (st === "OVERDUE") return true
    return Boolean(inv.dueDate && inv.dueDate < todayStr)
  })

  // 2. Alertes de stock (Rupture + Stock faible)
  const trackedSource =
    stockCatalog && stockCatalog.length > 0
      ? stockCatalog
      : lowStockAlerts && lowStockAlerts.length > 0
        ? lowStockAlerts
        : (services || []).filter((s: any) => Boolean(s.trackStock) && !s.deletedAt)

  const outOfStockItems: any[] = []
  const lowStockItems: any[] = []
  for (const item of trackedSource) {
    const qty = Number(item.stockQuantity ?? 0)
    const minAlert = Number(item.minStockAlert ?? 5)
    if (qty <= 0) {
      outOfStockItems.push(item)
    } else if (qty <= minAlert) {
      lowStockItems.push(item)
    }
  }

  // 3. Avoirs à rembourser : seulement ceux dont la facture est en trop-perçu (mission 09, lot 1).
  //    Un avoir sur une facture non soldée est imputé sur la créance : rien à rembourser.
  const openCreditNotes = (creditNotes || []).filter((cn) => isCreditNoteRefundDue(cn, invoices || [], creditNotes || []))

  const allNotifications: ActiveNotificationItem[] = []
  let totalOverdueAmount = 0
  let totalOpenCreditNotesAmount = 0

  for (const inv of overdueInvoices) {
    const netDue = getInvoiceNetRemaining(inv, creditNotes)
    totalOverdueAmount += netDue
    const code = cleanNotificationDocNumber(inv.number)
    allNotifications.push({
      id: `notif-inv-${inv.id}`,
      category: "overdue",
      title: `${code} — ${inv.clientName || "Client"}`,
      code,
      clientOrDetail: inv.clientName || "Client",
      dateLabel: `Échéance dépassée : ${inv.dueDate ? formatDate(inv.dueDate) : "—"}`,
      amount: netDue,
      targetPage: "invoices",
      targetSearch: code,
      targetFilter: "overdue",
    })
  }

  for (const item of outOfStockItems) {
    const title = getShortStockTitle(item)
    allNotifications.push({
      id: `notif-stock-out-${item.id}`,
      category: "stock",
      subType: "out_of_stock",
      title: `${title}`,
      code: title,
      clientOrDetail: `Article physique en rupture totale`,
      dateLabel: `Stock actuel : 0 unité • Seuil minimal d'alerte : ${item.minStockAlert ?? 5} unités`,
      stockBadge: "Rupture (0)",
      targetPage: "stock",
      targetSearch: title,
      targetFilter: "out_of_stock",
    })
  }

  for (const item of lowStockItems) {
    const title = getShortStockTitle(item)
    allNotifications.push({
      id: `notif-stock-low-${item.id}`,
      category: "stock",
      subType: "low_stock",
      title: `${title}`,
      code: title,
      clientOrDetail: `Article physique sous seuil critique`,
      dateLabel: `Stock restant : ${item.stockQuantity} unités • Seuil minimal d'alerte : ${item.minStockAlert ?? 5} unités`,
      stockBadge: `Stock faible (${item.stockQuantity})`,
      targetPage: "stock",
      targetSearch: title,
      targetFilter: "low_stock",
    })
  }

  for (const cn of openCreditNotes) {
    const code = cleanNotificationDocNumber(cn.number)
    const cnTotal = Number(cn.total ?? 0)
    totalOpenCreditNotesAmount += cnTotal
    allNotifications.push({
      id: `notif-cn-${cn.id}`,
      category: "credit-notes",
      title: `${code} — ${cn.clientName || "Client"}`,
      code,
      clientOrDetail: cn.clientName || "Client",
      dateLabel: `Émis le : ${cn.date ? formatDate(cn.date) : "—"}`,
      amount: cnTotal,
      targetPage: "credit-notes",
      targetSearch: code,
      targetFilter: "pending",
    })
  }

  return {
    allNotifications,
    overdueInvoices,
    outOfStockItems,
    lowStockItems,
    openCreditNotes,
    totalOverdueAmount,
    totalOpenCreditNotesAmount,
  }
}

function formatNumberCompact(value: number): string {
  return new Intl.NumberFormat("fr-FR", {
    style: "decimal",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(Math.round(value || 0))
    .replace(/[\u00a0\u202f ]/g, "\u202F")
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
  } = useStore(
    useShallow((state) => ({
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      services: state.services,
      stockCatalog: state.stockCatalog,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
      readNotificationIds: state.readNotificationIds || [],
      markNotificationRead: state.markNotificationRead,
      toggleNotificationRead: state.toggleNotificationRead,
      markAllNotificationsRead: state.markAllNotificationsRead,
      resetNotificationsReadState: state.resetNotificationsReadState,
    }))
  )

  const [activeCategory, setActiveCategory] = React.useState<NotificationCategory>("all")
  const [onlyUnread, setOnlyUnread] = React.useState<boolean>(false)
  const [searchQuery, setSearchQuery] = React.useState<string>("")

  React.useEffect(() => {
    void refreshStockData?.(false)
  }, [refreshStockData])

  useCommandFilter("notifications", setSearchQuery, (filterVal: string) => {
    if (["all", "overdue", "stock", "credit-notes", "unread"].includes(filterVal)) {
      setActiveCategory(filterVal as NotificationCategory)
    }
  })

  const {
    allNotifications,
    overdueInvoices,
    outOfStockItems,
    lowStockItems,
    openCreditNotes,
    totalOverdueAmount,
    totalOpenCreditNotesAmount,
  } = React.useMemo(
    () =>
      buildActiveNotifications({
        invoices,
        creditNotes,
        services,
        stockCatalog,
        lowStockAlerts,
      }),
    [invoices, creditNotes, services, stockCatalog, lowStockAlerts]
  )

  const readSet = React.useMemo(() => new Set(readNotificationIds || []), [readNotificationIds])

  const unreadNotifications = React.useMemo(
    () => allNotifications.filter((n) => !readSet.has(n.id)),
    [allNotifications, readSet]
  )

  const totalActiveCount = allNotifications.length
  const unreadCount = unreadNotifications.length
  const readCount = totalActiveCount - unreadCount
  const stockAlertsCount = outOfStockItems.length + lowStockItems.length

  const filteredNotifications = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return allNotifications.filter((item) => {
      const isRead = readSet.has(item.id)
      if (onlyUnread && isRead) return false
      if (activeCategory === "unread" && isRead) return false
      if (activeCategory === "overdue" && item.category !== "overdue") return false
      if (activeCategory === "stock" && item.category !== "stock") return false
      if (activeCategory === "credit-notes" && item.category !== "credit-notes") return false

      if (q) {
        const hay = `${item.title} ${item.code} ${item.clientOrDetail} ${item.dateLabel}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [allNotifications, readSet, onlyUnread, activeCategory, searchQuery])

  const handleMarkAllAsRead = () => {
    markAllNotificationsRead(allNotifications.map((n) => n.id))
  }

  const handleDirectAction = (item: ActiveNotificationItem) => {
    markNotificationRead(item.id)
    dispatchCommandNavigation(onNavigate, item.targetPage, item.targetSearch, item.targetFilter)
  }

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* En-tête exécutif de la page */}
      <div className="shrink-0 pb-4 border-b border-border bg-background z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-600 dark:text-rose-400">
              <Bell className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-2xl font-semibold text-foreground tracking-tighter">
                Centre de Notifications &amp; Alertes
              </h1>
              <p className="text-muted-foreground text-xs font-medium uppercase tracking-widest mt-0.5">
                Pilotage centralisé des échéances dépassées, ruptures de stock et avoirs clients à liquider
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Toggle rapide Non lues uniquement / Toutes */}
          <div className="flex items-center gap-1 bg-slate-100 dark:bg-secondary/60 p-1 rounded-lg border border-border">
            <Button
              variant={!onlyUnread ? "default" : "ghost"}
              size="sm"
              onClick={() => setOnlyUnread(false)}
              className={`text-xs h-7 px-3 rounded-md cursor-pointer ${
                !onlyUnread
                  ? "bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-foreground font-medium"
              }`}
            >
              Toutes ({totalActiveCount})
            </Button>
            <Button
              variant={onlyUnread ? "default" : "ghost"}
              size="sm"
              onClick={() => setOnlyUnread(true)}
              className={`text-xs h-7 px-3 rounded-md cursor-pointer ${
                onlyUnread
                  ? "bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-xs"
                  : "text-slate-600 dark:text-slate-300 hover:text-foreground font-medium"
              }`}
            >
              Non lues uniquement ({unreadCount})
            </Button>
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={unreadCount === 0}
            onClick={handleMarkAllAsRead}
            className="h-8 text-xs font-semibold gap-1.5 cursor-pointer border-border"
          >
            <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
            Tout marquer comme lu
          </Button>

          <Button
            variant="ghost"
            size="sm"
            disabled={readCount === 0}
            onClick={resetNotificationsReadState}
            className="h-8 text-xs font-medium gap-1.5 cursor-pointer text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Réinitialiser l&apos;état de lecture
          </Button>
        </div>
      </div>

      {/* Corps défilable */}
      <div className="flex-1 overflow-y-auto min-h-0 pt-4 pr-1 space-y-5">
        {/* 4 Cartes KPIs de synthèse */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* 1. Total Alertes Actives */}
          <Card className="bg-card border-border shadow-xs py-3.5 gap-2">
            <CardHeader className="px-4 py-0 pb-1">
              <CardDescription className="uppercase text-[10px] font-bold tracking-widest text-blue-600 flex items-center gap-1.5">
                <Bell className="w-3.5 h-3.5" /> Total Alertes Actives
              </CardDescription>
              <CardTitle className="text-2xl font-extrabold text-foreground font-mono tabular-nums mt-1 flex items-baseline gap-2">
                <span>{totalActiveCount}</span>
                <span className="text-xs font-semibold text-muted-foreground font-sans">alertes</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 flex items-center justify-between text-[11px]">
              <Badge
                variant="outline"
                className={
                  unreadCount > 0
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold"
                    : "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 font-bold"
                }
              >
                {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
              </Badge>
              <span className="text-muted-foreground font-medium tabular-nums">
                {readCount} traitée{readCount > 1 ? "s" : ""} / lue{readCount > 1 ? "s" : ""}
              </span>
            </CardContent>
          </Card>

          {/* 2. Factures en Retard */}
          <Card className="bg-card border-border shadow-xs py-3.5 gap-2">
            <CardHeader className="px-4 py-0 pb-1">
              <CardDescription className="uppercase text-[10px] font-bold tracking-widest text-rose-600 flex items-center gap-1.5">
                <FileWarning className="w-3.5 h-3.5" /> Factures en Retard
              </CardDescription>
              <CardTitle className="text-2xl font-extrabold text-rose-600 font-mono tabular-nums mt-1 flex items-baseline gap-2">
                <span>{overdueInvoices.length}</span>
                <span className="text-xs font-semibold text-muted-foreground font-sans">factures échues</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <p className="text-[11px] font-mono font-bold text-foreground/90 tabular-nums">
                Cumul : {formatNumberCompact(totalOverdueAmount)} FCFA
              </p>
            </CardContent>
          </Card>

          {/* 3. Alertes de Stock */}
          <Card className="bg-card border-border shadow-xs py-3.5 gap-2">
            <CardHeader className="px-4 py-0 pb-1">
              <CardDescription className="uppercase text-[10px] font-bold tracking-widest text-amber-600 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5" /> Alertes de Stock
              </CardDescription>
              <CardTitle className="text-2xl font-extrabold text-amber-600 font-mono tabular-nums mt-1 flex items-baseline gap-2">
                <span>{stockAlertsCount}</span>
                <span className="text-xs font-semibold text-muted-foreground font-sans">articles critiques</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0 flex items-center gap-2 text-[11px] font-semibold">
              <span className="text-rose-600 dark:text-rose-400">
                {outOfStockItems.length} Rupture{outOfStockItems.length > 1 ? "s" : ""}
              </span>
              <span className="text-muted-foreground">•</span>
              <span className="text-amber-600 dark:text-amber-400">
                {lowStockItems.length} Stock faible
              </span>
            </CardContent>
          </Card>

          {/* 4. Avoirs à Rembourser */}
          <Card className="bg-card border-border shadow-xs py-3.5 gap-2">
            <CardHeader className="px-4 py-0 pb-1">
              <CardDescription className="uppercase text-[10px] font-bold tracking-widest text-indigo-600 flex items-center gap-1.5">
                <RefreshCcw className="w-3.5 h-3.5" /> Avoirs à Rembourser
              </CardDescription>
              <CardTitle className="text-2xl font-extrabold text-indigo-600 font-mono tabular-nums mt-1 flex items-baseline gap-2">
                <span>{openCreditNotes.length}</span>
                <span className="text-xs font-semibold text-muted-foreground font-sans">avoirs ouverts</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-0">
              <p className="text-[11px] font-mono font-bold text-foreground/90 tabular-nums">
                Cumul : {formatNumberCompact(totalOpenCreditNotesAmount)} FCFA
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Barre de filtrage par liste déroulante + Recherche */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-card p-3 rounded-xl border border-border shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5">
            <Select
              value={activeCategory}
              onValueChange={(value) => setActiveCategory(value as NotificationCategory)}
            >
              <SelectTrigger
                aria-label="Filtrer par catégorie d'alerte"
                className="w-full sm:w-[250px] h-9 bg-background border-border text-xs font-medium"
              >
                <div className="flex items-center gap-2 truncate">
                  <Filter className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <SelectValue placeholder="Toutes les notifications" />
                </div>
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="all" className="text-xs font-medium">
                  Toutes ({totalActiveCount})
                </SelectItem>
                <SelectItem value="overdue" className="text-xs">
                  Factures en retard ({overdueInvoices.length})
                </SelectItem>
                <SelectItem value="stock" className="text-xs">
                  Stocks critiques ({stockAlertsCount})
                </SelectItem>
                <SelectItem value="credit-notes" className="text-xs">
                  Avoirs à rembourser ({openCreditNotes.length})
                </SelectItem>
                <SelectItem value="unread" className="text-xs">
                  Non lues ({unreadCount})
                </SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Rechercher une alerte, un document, un client ou un stock..."
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-border bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Liste détaillée des Notifications avec Actions Directes */}
        <Card className="border-border shadow-xs">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <Filter className="w-4 h-4 text-blue-600" />
                Journal Interactif des Alertes ({filteredNotifications.length})
              </CardTitle>
              <CardDescription className="text-xs mt-0.5">
                Cliquez sur la pastille à gauche pour basculer l&apos;état Lu / Non lu ou utilisez le bouton d&apos;action directe à droite.
              </CardDescription>
            </div>
          </CardHeader>
          <CardContent className="pt-2">
            {filteredNotifications.length === 0 ? (
              <div className="py-12 text-center flex flex-col items-center justify-center gap-2 border border-dashed border-border rounded-xl">
                <CheckCircle2 className="w-10 h-10 text-emerald-500/60" />
                <p className="text-sm font-semibold text-foreground">Aucune notification à afficher dans cette vue</p>
                <p className="text-xs text-muted-foreground">
                  Toutes les alertes correspondant à vos filtres ont été traitées ou lues.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-border/70">
                {filteredNotifications.map((item) => {
                  const isRead = readSet.has(item.id)
                  return (
                    <div
                      key={item.id}
                      className={`py-3.5 px-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3 transition-colors rounded-lg ${
                        isRead
                          ? "opacity-70 bg-transparent hover:bg-secondary/20"
                          : "bg-blue-500/[0.03] dark:bg-blue-500/[0.06] hover:bg-secondary/40"
                      }`}
                    >
                      {/* Partie Gauche : Pastille Lu/Non lu + Icône + Détails */}
                      <div className="flex items-start gap-3 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => toggleNotificationRead(item.id)}
                          title={isRead ? "Marquer comme non lu" : "Marquer comme lu"}
                          className="mt-2 shrink-0 p-1 cursor-pointer group"
                        >
                          <span
                            className={`block w-2.5 h-2.5 rounded-full transition-all ${
                              isRead
                                ? "bg-muted-foreground/30 group-hover:bg-blue-500"
                                : item.category === "overdue"
                                  ? "bg-rose-500 ring-4 ring-rose-500/15"
                                  : "bg-blue-600 ring-4 ring-blue-600/15"
                            }`}
                          />
                        </button>

                        <div
                          className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center mt-0.5 border ${
                            item.category === "overdue"
                              ? "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400"
                              : item.category === "stock"
                                ? item.subType === "out_of_stock"
                                  ? "bg-rose-500/10 border-rose-500/20 text-rose-600 dark:text-rose-400"
                                  : "bg-amber-500/10 border-amber-500/20 text-amber-600 dark:text-amber-400"
                                : "bg-indigo-500/10 border-indigo-500/20 text-indigo-600 dark:text-indigo-400"
                          }`}
                        >
                          {item.category === "overdue" ? (
                            <FileWarning className="w-4 h-4" />
                          ) : item.category === "stock" ? (
                            item.subType === "out_of_stock" ? (
                              <PackageX className="w-4 h-4" />
                            ) : (
                              <AlertTriangle className="w-4 h-4" />
                            )
                          ) : (
                            <RefreshCcw className="w-4 h-4" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-sm font-bold text-foreground">{item.title}</span>
                            {!isRead ? (
                              <Badge className="bg-blue-600/10 text-blue-600 dark:text-blue-400 border border-blue-500/20 text-[10px] py-0 px-1.5 font-bold">
                                Non lue
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] py-0 px-1.5 text-muted-foreground">
                                Lue
                              </Badge>
                            )}
                          </div>
                          <p className="text-xs font-medium text-muted-foreground">
                            {item.dateLabel}
                          </p>
                        </div>
                      </div>

                      {/* Partie Droite : Montant / Niveau Stock + Boutons d'action directe */}
                      <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 pl-9 lg:pl-0 shrink-0">
                        {item.amount !== undefined && (
                          <span
                            className={`text-sm font-extrabold font-mono tabular-nums whitespace-nowrap ${
                              item.category === "overdue"
                                ? "text-rose-600 dark:text-rose-400"
                                : "text-indigo-600 dark:text-indigo-400"
                            }`}
                          >
                            {formatCurrency(item.amount)}
                          </span>
                        )}

                        {item.stockBadge && (
                          <Badge
                            variant="outline"
                            className={
                              item.subType === "out_of_stock"
                                ? "border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400 font-bold text-xs"
                                : "border-amber-500/30 bg-amber-500/10 text-amber-600 dark:text-amber-400 font-bold text-xs"
                            }
                          >
                            {item.stockBadge}
                          </Badge>
                        )}

                        <div className="flex items-center gap-2">
                          <Button
                            size="sm"
                            onClick={() => handleDirectAction(item)}
                            className={`h-8 text-xs font-semibold gap-1.5 cursor-pointer ${
                              item.category === "overdue"
                                ? "bg-rose-600 hover:bg-rose-700 text-white"
                                : item.category === "stock"
                                  ? "bg-amber-600 hover:bg-amber-700 text-white"
                                  : "bg-indigo-600 hover:bg-indigo-700 text-white"
                            }`}
                          >
                            {item.category === "overdue"
                              ? "Voir / Encaisser"
                              : item.category === "stock"
                                ? "Gérer le stock"
                                : "Voir / Rembourser"}
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </Button>

                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => toggleNotificationRead(item.id)}
                            className="h-8 text-xs font-medium gap-1.5 cursor-pointer border-border"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            {isRead ? "Marquer non lu" : "Marquer comme lu"}
                          </Button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

