"use client"

import * as React from "react"
import { Bell, CheckCheck } from "lucide-react"
import { useShallow } from "zustand/react/shallow"
import { Button } from "@workspace/ui/components/button"
import { EmptyState } from "@workspace/ui/components/empty-state"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice } from "@workspace/ui/components/popover-parts"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { useStore } from "@/lib/store"
import { cn, formatCurrency } from "@/lib/utils"
import { alertDetail, alertLook, buildActiveNotifications, type ActiveNotificationItem } from "@/lib/utils/active-notifications"

interface Section {
  category: ActiveNotificationItem["category"]
  title: (count: number) => string
  /** Nombre d'alertes montrées dans la bulle ; les autres sont sur la page Notifications. */
  shown: number
}

const SECTIONS: readonly Section[] = [
  { category: "overdue", title: (n) => `${n} facture${n > 1 ? "s" : ""} en retard`, shown: 3 },
  { category: "stock", title: (n) => `${n} article${n > 1 ? "s" : ""} à réapprovisionner`, shown: 2 },
  { category: "credit-notes", title: (n) => `${n} avoir${n > 1 ? "s" : ""} à rembourser`, shown: 2 },
]

/** Cloche : les alertes les plus urgentes de chaque sorte, et l'accès à la page complète. */
export function NotificationsMenu({ onNavigate, triggerVariant }: { onNavigate?: (page: string) => void; triggerVariant: "glass" | "outline" }) {
  const {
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
      invoices: state.invoices,
      creditNotes: state.creditNotes,
      services: state.services,
      stockCatalog: state.stockCatalog,
      lowStockAlerts: state.lowStockAlerts,
      refreshStockData: state.refreshStockData,
      readNotificationIds: state.readNotificationIds,
      markNotificationRead: state.markNotificationRead,
      markAllNotificationsRead: state.markAllNotificationsRead,
      pruneReadNotifications: state.pruneReadNotifications,
      // Tant que les données ne sont pas là, aucune alerte n'existe : ne pas en conclure qu'elles sont réglées.
      isAlertDataReady: Boolean(state.isDataLoaded && state.lastStockFetchAt > 0 && state.notificationReadOwnerId),
    }))
  )
  const [open, setOpen] = React.useState(false)

  React.useEffect(() => {
    void refreshStockData?.(false)
  }, [refreshStockData])

  const { allNotifications, totalOverdueAmount } = React.useMemo(
    () => buildActiveNotifications({ invoices, creditNotes, services, stockCatalog, lowStockAlerts }),
    [invoices, creditNotes, services, stockCatalog, lowStockAlerts]
  )

  React.useEffect(() => {
    if (isAlertDataReady) pruneReadNotifications?.(allNotifications.map((n) => n.id))
  }, [isAlertDataReady, allNotifications, pruneReadNotifications])

  const readSet = React.useMemo(() => new Set(readNotificationIds || []), [readNotificationIds])
  const total = allNotifications.length
  const unreadCount = allNotifications.filter((n) => !readSet.has(n.id)).length

  const openAlert = (item: ActiveNotificationItem) => {
    markNotificationRead(item.id)
    setOpen(false)
    dispatchCommandNavigation(onNavigate, item.targetPage, item.targetSearch, item.targetFilter)
  }
  const openCenter = (category: string) => {
    setOpen(false)
    dispatchCommandNavigation(onNavigate, "notifications", "", category)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant={triggerVariant}
          size="icon"
          aria-label={unreadCount > 0 ? `Notifications (${unreadCount} non lue${unreadCount > 1 ? "s" : ""})` : "Notifications"}
          className="relative"
        >
          <Bell className="size-[19px]" aria-hidden="true" />
          {unreadCount > 0 && (
            <span
              aria-hidden="true"
              className={cn(
                "absolute -top-[5px] -right-[5px] min-w-5 rounded-full bg-[#d5343a] px-[5px] py-[3px] text-center text-[11.5px] leading-[1.2] font-bold text-white tabular-nums",
                triggerVariant === "glass" ? "ring-2 ring-[rgba(10,26,72,.9)]" : "ring-2 ring-background"
              )}
            >
              {unreadCount}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Notifications" className="flex w-[396px] flex-col overflow-hidden p-0">
        <div className="flex min-h-14 shrink-0 items-center justify-between gap-3 py-2 pr-2.5 pl-[18px]">
          <p className="text-base font-bold tracking-[-0.01em]">
            À traiter
            {unreadCount > 0 && (
              <span className="ml-2 text-sm font-medium tracking-normal text-muted-foreground">
                {unreadCount} non lue{unreadCount > 1 ? "s" : ""}
              </span>
            )}
          </p>
          {unreadCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="text-primary"
              onClick={() => markAllNotificationsRead(allNotifications.map((n) => n.id))}
            >
              <CheckCheck aria-hidden="true" />
              Tout marquer comme lu
            </Button>
          )}
        </div>
        {total === 0 ? (
          <EmptyState
            icon={Bell}
            className="px-6 pt-2 pb-7"
            illustration="bouclier"
            title="Rien à signaler"
            description="Aucune facture en retard, aucun article à réapprovisionner, aucun avoir à rembourser."
          />
        ) : (
          <>
            <div className="max-h-[min(440px,calc(100vh-220px))] space-y-2 overflow-y-auto overscroll-contain px-2 pb-2">
              {SECTIONS.map((section) => {
                const items = allNotifications.filter((n) => n.category === section.category)
                if (items.length === 0) return null
                return (
                  <section key={section.category} aria-label={section.title(items.length)}>
                    <div className="flex items-center justify-between gap-3 px-2.5 py-1 text-xs">
                      <span className="font-semibold text-muted-foreground">{section.title(items.length)}</span>
                      {section.category === "overdue" && (
                        <span className="font-semibold text-corail-ink tabular-nums">{formatCurrency(totalOverdueAmount)}</span>
                      )}
                    </div>
                    {items.slice(0, section.shown).map((item) => {
                      const { icon, tone } = alertLook(item)
                      const isRead = readSet.has(item.id)
                      return (
                        <PopoverChoice
                          key={item.id}
                          icon={icon}
                          tone={tone}
                          onClick={() => openAlert(item)}
                          title={
                            <span className="flex items-baseline justify-between gap-3">
                              <span className={cn("truncate", isRead && "font-medium")}>
                                {item.name}
                                {!isRead && <span className="sr-only"> (non lue)</span>}
                              </span>
                              {item.amount !== undefined && (
                                <span className="shrink-0 whitespace-nowrap tabular-nums">{formatCurrency(item.amount)}</span>
                              )}
                            </span>
                          }
                          hint={alertDetail(item, true)}
                          end={!isRead ? <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-primary" /> : undefined}
                        />
                      )
                    })}
                    {items.length > section.shown && (
                      <Button variant="link" size="sm" className="ml-[46px] px-2.5" onClick={() => openCenter(section.category)}>
                        {items.length - section.shown === 1 ? "Voir l'autre" : `Voir les ${items.length - section.shown} autres`}
                      </Button>
                    )}
                  </section>
                )
              })}
            </div>
            <div className="shrink-0 border-t border-border p-2">
              <Button variant="soft" className="w-full" onClick={() => openCenter("all")}>
                Voir toutes les notifications ({total})
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  )
}
