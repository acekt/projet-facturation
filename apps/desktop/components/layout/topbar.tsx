"use client"

import * as React from "react"
import { motion } from "framer-motion"
import {
  Search,
  Bell,
  Command,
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
import { cn } from "@/lib/utils"
import { useStore, type User, type Invoice } from "@/lib/store"
import { useShallow } from "zustand/react/shallow"
import { formatCurrency, formatDate } from "@/lib/utils"
import { isInvoicePendingPayment, isOpenCreditNote, getInvoiceNetRemaining } from "@/lib/utils/counters"
import { buildActiveNotifications } from "@/components/pages/notifications"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { logoutUser } from "@/app/actions/auth.actions"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import { Avatar, AvatarFallback } from "@workspace/ui/components/avatar"
import { ThemeToggle } from "@/components/theme-toggle"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@workspace/ui/components/alert-dialog"

export interface TopBarProps {
  collapsed: boolean
  onCommandOpen: () => void
  onOpenPasswordChange?: () => void
  onNavigate?: (page: string) => void
  onCopilotToggle?: () => void
  copilotOpen?: boolean
  user?: User | null
}

function getShortStockName(item: { name?: string; stockItemName?: string | null }): string {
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

function cleanDocNumber(num?: string | null): string {
  if (!num) return ""
  return num.replace(/-[0-9A-Fa-f]{4}$/i, "")
}

export function TopBar({ collapsed, onCommandOpen, onOpenPasswordChange, onNavigate, onCopilotToggle, copilotOpen, user: propUser }: TopBarProps) {
  const {
    user: storeUser,
    setUser,
    invoices,
    creditNotes,
    services,
    stockCatalog,
    lowStockAlerts,
    refreshStockData,
    readNotificationIds,
    markNotificationRead,
    markAllNotificationsRead,
  } = useStore(
    useShallow((state) => ({
      user: state.user,
      setUser: state.setUser,
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      services: state.services,
      stockCatalog: state.stockCatalog,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
      readNotificationIds: state.readNotificationIds || [],
      markNotificationRead: state.markNotificationRead,
      markAllNotificationsRead: state.markAllNotificationsRead,
    }))
  )
  const user = propUser || storeUser
  const [showLogoutDialog, setShowLogoutDialog] = React.useState(false)
  const [isLoggingOut, setIsLoggingOut] = React.useState(false)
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

  const handleConfirmLogout = async () => {
    setIsLoggingOut(true)
    // Cloud (borné à 2 s) et cookie local en parallèle ; on attend les deux avant de quitter
    const results = await Promise.allSettled([supabaseSession.logout(), logoutUser()])
    results.forEach((r) => {
      if (r.status === "rejected") console.warn("Erreur logout:", r.reason)
    })
    setUser(null)
    window.location.href = '/login'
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
          onClick={onCommandOpen}
          className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-secondary/50 border border-border text-muted-foreground hover:text-foreground hover:bg-secondary transition-all group cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span className="text-sm">Rechercher...</span>
          <div className="flex items-center gap-1 ml-4">
            <kbd className="px-1.5 py-0.5 text-xs rounded bg-muted border border-border font-mono">
              <Command className="w-3 h-3 inline" />
            </kbd>
            <kbd className="px-1.5 py-0.5 text-xs rounded bg-muted border border-border font-mono">K</kbd>
          </div>
        </button>

        <div className="flex items-center gap-2">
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
                  "hidden md:inline-flex items-center px-1.5 py-0.5 text-[10px] rounded font-mono border",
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
                aria-label="Notifications et alertes métier"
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
                  <DropdownMenuLabel className="p-0 text-xs font-bold uppercase tracking-wider text-foreground">
                    Centre d&apos;alertes
                  </DropdownMenuLabel>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 tabular-nums">
                    {unreadAlertsCount} non lue{unreadAlertsCount > 1 ? "s" : ""}
                  </span>
                </div>
                {unreadAlertsCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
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
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400 flex items-center justify-between">
                        <span>Factures en retard ({overdueInvoices.length})</span>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationsCenter("overdue")}
                          className="hover:underline cursor-pointer"
                        >
                          Voir tout ({overdueInvoices.length})
                        </button>
                      </div>
                      {overdueInvoices.slice(0, 3).map((inv) => {
                        const netDue = getInvoiceNetRemaining(inv, creditNotes)
                        const displayNumber = cleanDocNumber(inv.number)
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
                                <span className="text-[11px] font-bold text-rose-600 dark:text-rose-400 tabular-nums whitespace-nowrap font-mono">
                                  {formatCurrency(netDue)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-foreground/80 font-medium truncate min-w-0 flex-1">
                                  {inv.clientName}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono whitespace-nowrap shrink-0">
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
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400 flex items-center justify-between">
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
                          const title = getShortStockName(item)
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
                                    {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-blue-600 shrink-0" />}
                                    <span className="truncate">{title}</span>
                                  </span>
                                  {isOut ? (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-600 dark:text-rose-400 whitespace-nowrap shrink-0">
                                      Rupture (0)
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-400 whitespace-nowrap shrink-0">
                                      Stock faible ({item.stockQuantity})
                                    </span>
                                  )}
                                </div>
                                <p className="text-[10px] text-muted-foreground whitespace-nowrap">
                                  Seuil d&apos;alerte : {item.minStockAlert ?? 5} unités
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
                      <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400 flex items-center justify-between">
                        <span>Avoirs à rembourser ({openCreditNotes.length})</span>
                        <button
                          type="button"
                          onClick={() => handleOpenNotificationsCenter("credit-notes")}
                          className="hover:underline cursor-pointer"
                        >
                          Voir tout ({openCreditNotes.length})
                        </button>
                      </div>
                      {openCreditNotes.slice(0, 2).map((cn) => {
                        const displayCnNumber = cleanDocNumber(cn.number)
                        const notifId = `notif-cn-${cn.id}`
                        const isUnread = !readSet.has(notifId)
                        return (
                          <DropdownMenuItem
                            key={cn.id}
                            onClick={() => handleAlertClick("credit-notes", displayCnNumber, "pending", notifId)}
                            className="flex items-start gap-2.5 py-1.5 px-2.5 cursor-pointer rounded-lg"
                          >
                            <RefreshCcw className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                            <div className="flex-1 min-w-0 space-y-0.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-xs font-bold text-foreground flex items-center gap-1.5">
                                  {isUnread && <span className="w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />}
                                  {displayCnNumber}
                                </span>
                                <span className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 tabular-nums whitespace-nowrap font-mono">
                                  {formatCurrency(cn.total)}
                                </span>
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-foreground/80 font-medium truncate min-w-0 flex-1">
                                  {cn.clientName}
                                </span>
                                <span className="text-[10px] text-muted-foreground font-mono whitespace-nowrap shrink-0">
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
                  className="w-full py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold flex items-center justify-center gap-2 transition-colors shadow-xs cursor-pointer"
                >
                  <span>Voir plus — Gérer toutes les notifications ({totalAlertsCount})</span>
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
                    {user?.name?.substring(0, 2).toUpperCase() || 'AD'}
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

      {/* Confirmation Popup de Déconnexion TopBar */}
      <AlertDialog open={showLogoutDialog} onOpenChange={setShowLogoutDialog}>
        <AlertDialogContent className="bg-card border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Confirmer la déconnexion</AlertDialogTitle>
            <AlertDialogDescription>
              Êtes-vous sûr de vouloir vous déconnecter de l'application Facturier ?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isLoggingOut}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleConfirmLogout()
              }}
              disabled={isLoggingOut}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isLoggingOut ? "Déconnexion..." : "Se déconnecter"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

