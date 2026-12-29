"use client"

import * as React from "react"
import { motion } from "framer-motion"
import {
  Search,
  Bell,
  LogOut,
  KeyRound,
  AlertTriangle,
  FileWarning,
  PackageX,
  RefreshCcw,
  CheckCircle2,
  CheckCheck,
  ArrowRight,
  Sparkles,
} from "lucide-react"
import { useStore, type User, type Invoice } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { cn, formatCurrency, formatDate, getInitials } from "@/lib/utils"
import { getCreditNoteRefundAmount, getInvoiceNetRemaining } from "@/lib/utils/counters"
import { buildActiveNotifications } from "@/components/pages/notifications"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { getStockItemName, getStockThreshold } from "@/lib/utils/stock-item"
import { LogoutDialog } from "@/components/auth/LogoutDialog"
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { ThemeToggle } from "@/components/theme-toggle"
import { UpdateButton } from "@/components/layout/update-button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"

export interface TopBarProps {
  collapsed: boolean
  onCommandOpen: () => void
  onOpenPasswordChange?: () => void
  onNavigate?: (page: string) => void
  onCopilotToggle?: () => void
  copilotOpen?: boolean
  user?: User | null
}

export function TopBar({ collapsed, onCommandOpen, onOpenPasswordChange, onNavigate, onCopilotToggle, copilotOpen, user: propUser }: TopBarProps) {
  const {
    user: storeUser,
    invoices,
    creditNotes,
    services,
    stockCatalog,
    lowStockAlerts,
    refreshStockData,
    readNotificationIds,
    markNotificationRead,
    markAllNotificationsRead,
    pruneReadNotifications,
    isAlertDataReady,
  } = useStore(
    useShallow((state) => ({
      user: state.user,
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      services: state.services,
      stockCatalog: state.stockCatalog,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
      readNotificationIds: state.readNotificationIds || [],
      markNotificationRead: state.markNotificationRead,
      markAllNotificationsRead: state.markAllNotificationsRead,
      pruneReadNotifications: state.pruneReadNotifications,
      // Tant que les données ne sont pas là, aucune alerte n'existe : ne pas en conclure qu'elles sont réglées.
      isAlertDataReady: Boolean(state.isDataLoaded && state.lastStockFetchAt > 0 && state.notificationReadOwnerId),
    }))
  )
  const user = propUser || storeUser
  const [showLogoutDialog, setShowLogoutDialog] = React.useState(false)
  const [bellOpen, setBellOpen] = React.useState(false)

  React.useEffect(() => {
    void refreshStockData?.(false)
  }, [refreshStockData])

  const {
    allNotifications,
    overdueInvoices,
    outOfStockItems,
    lowStockItems,
    openCreditNotes,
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

  React.useEffect(() => {
    if (isAlertDataReady) pruneReadNotifications?.(allNotifications.map((n) => n.id))
  }, [isAlertDataReady, allNotifications, pruneReadNotifications])

  const readSet = React.useMemo(() => new Set(readNotificationIds || []), [readNotificationIds])
  const totalAlertsCount = allNotifications.length
  const unreadAlertsCount = React.useMemo(
    () => allNotifications.filter((n) => !readSet.has(n.id)).length,
    [allNotifications, readSet]
  )

  const handleAlertClick = (page: string, searchQuery?: string, statusFilter?: string, notifId?: string) => {
    if (notifId) {
      markNotificationRead(notifId)
    }
    setBellOpen(false)
    dispatchCommandNavigation(onNavigate, page, searchQuery, statusFilter)
  }

  const handleOpenNotificationsCenter = (categoryFilter: string = "all") => {
    setBellOpen(false)
    dispatchCommandNavigation(onNavigate, "notifications", "", categoryFilter)
  }

  const handleMarkAllRead = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    markAllNotificationsRead(allNotifications.map((n) => n.id))
  }

  return (
    <>
      <motion.header
        initial={false}
        animate={{ marginLeft: collapsed ? 72 : 260 }}
        transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
        className="fixed top-0 right-0 h-16 bg-background/80 backdrop-blur-xl border-b border-border flex items-center justify-between px-6 z-40"
        style={{ left: 0 }}
      >
        <button
          type="button"
          onClick={onCommandOpen}
          className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-secondary/50 border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-all group cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span className="text-sm">Rechercher…</span>
          <div className="hidden xl:flex items-center gap-1 ml-4">
            <kbd className="px-1.5 py-0.5 text-xs rounded bg-muted border border-border font-mono">Ctrl</kbd>
            <kbd className="px-1.5 py-0.5 text-xs rounded bg-muted border border-border font-mono">K</kbd>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <UpdateButton className="mr-1" />
          {onCopilotToggle && (
            <button
              type="button"
              onClick={onCopilotToggle}
              aria-label="Ouvrir Facturier Copilot IA (Ctrl+J)"
              aria-expanded={Boolean(copilotOpen)}
              className={cn(
                "inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer",
                copilotOpen
                  ? "bg-indigo-600 text-white border-indigo-600 shadow-sm shadow-indigo-600/25"
                  : "bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/40 dark:to-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/60 hover:border-indigo-400"
              )}
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>Copilot IA</span>
              <kbd
                className={cn(
                  "hidden xl:inline-flex items-center px-1.5 py-0.5 text-[10px] rounded font-mono border",
                  copilotOpen
                    ? "bg-white/15 border-white/25 text-white"
                    : "bg-background/80 border-indigo-200/80 dark:border-indigo-800/80 text-indigo-600 dark:text-indigo-300"
                )}
              >
                Ctrl+J
              </kbd>
            </button>
          )}
          <ThemeToggle />

          <DropdownMenu open={bellOpen} onOpenChange={setBellOpen}>
            <DropdownMenuTrigger asChild>
              <button
                aria-label={unreadAlertsCount > 0 ? `Notifications (${unreadAlertsCount} non lue${unreadAlertsCount > 1 ? "s" : ""})` : "Notifications"}
                className="relative p-2.5 rounded-xl text-muted-foreground hover:text-foreground hover:bg-secondary transition-colors border border-transparent hover:border-border cursor-pointer outline-none"
              >
                <Bell className="w-5 h-5" />
                {unreadAlertsCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-background tabular-nums">
                    {unreadAlertsCount}
                  </span>
                )}
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              align="end"
              sideOffset={8}
              className="w-[390px] p-0 overflow-hidden shadow-xl border-border flex flex-col"
            >
              {/* En-tête fixe de la cloche */}
              <div className="flex items-center justify-between px-3.5 py-2.5 bg-popover border-b border-border shrink-0">
                <div className="flex items-center gap-2">
                  <DropdownMenuLabel className="p-0 text-sm font-semibold text-foreground">
                    Notifications
                  </DropdownMenuLabel>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 tabular-nums">
                    {unreadAlertsCount} non lue{unreadAlertsCount > 1 ? "s" : ""}
                  </span>
                </div>
                {unreadAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-primary hover:underline cursor-pointer"
                  >
                    <CheckCheck className="w-3 h-3" />
                    Tout marquer comme lu
                  </button>
                )}
              </div>

              {totalAlertsCount === 0 ? (
                <div className="py-6 px-4 text-center text-xs text-muted-foreground flex flex-col items-center gap-2">
                  <CheckCircle2 className="w-6 h-6 text-emerald-500" />
                  <span>Aucune alerte critique en attente.</span>
                </div>
              ) : (
                <div className="max-h-[min(420px,calc(100vh-150px))] overflow-y-auto overscroll-contain px-2 py-1.5 space-y-1">
                  {/* 1. Factures en retard (Aperçu condensé : max 3) */}
                  {overdueInvoices.length > 0 && (
                    <div className="mb-1">
                      <div className="px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-center justify-between">
                        <span>Factures en retard ({overdueInvoices.length})</span>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationsCenter("overdue")}
                          className="hover:underline cursor-pointer"
                        >
                          Voir tout
                        </button>
                      </div>
                      {overdueInvoices.slice(0, 3).map((inv) => {
                        const netDue = getInvoiceNetRemaining(inv, creditNotes)
                        const displayNumber = displayDocumentNumber(inv.number)
                        const notifId = `notif-inv-${inv.id}`
                        const isUnread = !readSet.has(notifId)
                        return (
                          <DropdownMenuItem
                            key={inv.id}
                            onClick={() => handleAlertClick("invoices", displayNumber, "overdue", notifId)}
                            className="flex items-start gap-2.5 py-1.5 px-2.5 cursor-pointer rounded-lg"
                          >
                            <FileWarning className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-1.5">
                                  {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 shrink-0" />}
                                  {displayNumber}
                                </span>
                                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap">
                                  {formatCurrency(netDue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-foreground/80 font-medium truncate min-w-0 flex-1">
                                  {inv.clientName}
                                </span>
                                <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                                  Échéance {inv.dueDate ? formatDate(inv.dueDate) : "—"}
                                </span>
                              </div>
                            </div>
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                  )}

                  {/* 2. Rupture de stock & Stock faible (Aperçu condensé : max 2) */}
                  {(outOfStockItems.length > 0 || lowStockItems.length > 0) && (
                    <div className="mb-1">
                      <DropdownMenuSeparator />
                      <div className="px-2.5 py-1 text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center justify-between">
                        <span>Alertes de stock ({outOfStockItems.length + lowStockItems.length})</span>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationsCenter("stock")}
                          className="hover:underline cursor-pointer"
                        >
                          Voir tout
                        </button>
                      </div>
                      {[
                        ...outOfStockItems.map((i) => ({ ...i, _type: "out" as const })),
                        ...lowStockItems.map((i) => ({ ...i, _type: "low" as const })),
                      ]
                        .slice(0, 2)
                        .map((item) => {
                          const title = getStockItemName(item)
                          const isOut = item._type === "out"
                          const notifId = isOut ? `notif-stock-out-${item.id}` : `notif-stock-low-${item.id}`
                          const isUnread = !readSet.has(notifId)
                          return (
                            <DropdownMenuItem
                              key={`${item._type}-${item.id}`}
                              onClick={() =>
                                handleAlertClick("stock", title, isOut ? "out_of_stock" : "low_stock", notifId)
                              }
                              className="flex items-start gap-2.5 py-1.5 px-2.5 cursor-pointer rounded-lg"
                            >
                              {isOut ? (
                                <PackageX className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                              ) : (
                                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                              )}
                              <div className="flex-1 min-w-0 space-y-0.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-bold text-foreground truncate flex items-center gap-1.5">
                                    {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-primary shrink-0" />}
                                    <span className="truncate">{title}</span>
                                  </span>
                                  {isOut ? (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
                                      En rupture
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                                      Stock faible ({item.stockQuantity})
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-muted-foreground whitespace-nowrap">
                                  Seuil d&apos;alerte : {getStockThreshold(item)}
                                </p>
                              </div>
                            </DropdownMenuItem>
                          )
                        })}
                    </div>
                  )}

                  {/* 3. Avoirs ouverts à rembourser (Aperçu condensé : max 2) */}
                  {openCreditNotes.length > 0 && (
                    <div className="pb-0.5">
                      <DropdownMenuSeparator />
                      <div className="px-2.5 py-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center justify-between">
                        <span>Avoirs à rembourser ({openCreditNotes.length})</span>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationsCenter("credit-notes")}
                          className="hover:underline cursor-pointer"
                        >
                          Voir tout
                        </button>
                      </div>
                      {openCreditNotes.slice(0, 2).map((cn) => {
                        const displayCnNumber = displayDocumentNumber(cn.number)
                        const notifId = `notif-cn-${cn.id}`
                        const isUnread = !readSet.has(notifId)
                        return (
                          <DropdownMenuItem
                            key={cn.id}
                            onClick={() => handleAlertClick("credit-notes", displayCnNumber, "open", notifId)}
                            className="flex items-start gap-2.5 py-1.5 px-2.5 cursor-pointer rounded-lg"
                          >
                            <RefreshCcw className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-1.5">
                                  {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />}
                                  {displayCnNumber}
                                </span>
                                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums whitespace-nowrap">
                                  {formatCurrency(getCreditNoteRefundAmount(cn, invoices, creditNotes))}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-foreground/80 font-medium truncate min-w-0 flex-1">
                                  {cn.clientName}
                                </span>
                                <span className="text-[11px] text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                                  Émis le {cn.date ? formatDate(cn.date) : "—"}
                                </span>
                              </div>
                            </div>
                          </DropdownMenuItem>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {/* Pied de menu fixe (Sticky Footer) : Voir plus — Gérer toutes les notifications */}
              <div className="p-2 bg-muted/40 border-t border-border shrink-0">
                <button
                  type="button"
                  onClick={() => handleOpenNotificationsCenter("all")}
                  className="w-full py-2 px-3 rounded-lg bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                >
                  <span>Voir toutes les notifications ({totalAlertsCount})</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          <div className="w-px h-8 bg-border mx-2" />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="flex items-center gap-3 hover:bg-secondary/50 p-1.5 pr-2 rounded-full transition-colors text-left outline-none cursor-pointer">
                <div className="hidden sm:flex flex-col items-end">
                  <p className="text-sm font-bold text-foreground leading-none">{user?.name || 'Utilisateur'}</p>
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mt-1">
                    {user?.role === 'admin' ? 'Administrateur' : 'Opérateur'}
                  </p>
                </div>
                <Avatar className="w-9 h-9 ring-2 ring-background bg-secondary">
                  <AvatarFallback className="bg-primary/10 text-primary font-bold text-sm">
                    {getInitials(user?.name, "U")}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem onClick={() => onOpenPasswordChange?.()} className="cursor-pointer">
                <KeyRound className="w-4 h-4 mr-2" />
                Changer mon mot de passe
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setShowLogoutDialog(true)} className="text-destructive cursor-pointer">
                <LogOut className="w-4 h-4 mr-2" />
                Déconnexion
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </motion.header>

      <LogoutDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog} />
    </>
  )
}

