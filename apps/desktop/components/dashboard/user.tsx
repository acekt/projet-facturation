"use client"

import * as React from "react"
import { ArrowDownLeft, Send } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { KpiSlab } from "@workspace/ui/components/kpi-slab"
import { PhotoPage } from "@workspace/ui/components/photo-hero"
import { ActivityChart, type ChartView } from "@/components/dashboard/ActivityChart"
import { focusReminders, REMINDERS_ID } from "@/components/dashboard/admin"
import { TopClientsCard } from "@/components/dashboard/cards"
import { DashboardActivityTimeline } from "@/components/dashboard/DashboardActivityTimeline"
import { DashboardHero } from "@/components/dashboard/DashboardHero"
import { DashboardLoadError } from "@/components/dashboard/DashboardLoadError"
import { CollectedCell, OwnInvoicesCell, OwnQuotesCell, ReceivableCell } from "@/components/dashboard/kpis"
import { PeriodMenu } from "@/components/dashboard/PeriodMenu"
import { RemindersCard } from "@/components/dashboard/RemindersCard"
import { DashboardSkeleton } from "@/components/dashboard/skeleton"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { useActivityYears } from "@/lib/hooks/useActivityYears"
import { useDashboardMetrics } from "@/lib/hooks/useDashboardMetrics"
import { isDocumentOwner } from "@/lib/permissions"
import { useStore } from "@/lib/store"
import { getLocalTodayIso } from "@/lib/utils"
import { chartScopes, firstNameOf, heroMessage, overdueReminders, periodText } from "@/lib/utils/dashboard-view"

const CHART_VIEWS: readonly ChartView[] = [
  {
    id: "collected",
    label: "Encaissé",
    icon: ArrowDownLeft,
    tone: "turquoise",
    series: [{ key: "collected", label: "Paiements reçus sur mes factures", tone: "turquoise" }],
    empty: "Aucun paiement reçu sur cette période.",
  },
]

/** Tableau de bord de l'opérateur : le même écran, limité à ses propres documents. */
export function DashboardUser({ onNavigate }: { onNavigate: (page: string) => void }) {
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  const user = useStore((state) => state.user)
  const invoices = useStore((state) => state.invoices)
  const creditNotes = useStore((state) => state.creditNotes)
  const years = useActivityYears()
  const { data, loadError, retry, range, custom, choose } = useDashboardMetrics("Vos indicateurs n'ont pas pu être actualisés.")

  const today = getLocalTodayIso()
  const own = React.useMemo(() => invoices.filter((invoice) => !invoice.deletedAt && isDocumentOwner(invoice.created_by, user?.id)), [invoices, user?.id])
  const reminders = React.useMemo(() => overdueReminders(own, creditNotes, today), [own, creditNotes, today])

  if (!mounted) return <DashboardSkeleton />

  const text = periodText(range, custom, today)
  const message = heroMessage({
    invoiceCount: own.length,
    overdueCount: reminders.length,
    overdueAmount: reminders.reduce((sum, reminder) => sum + reminder.remaining, 0),
    pendingAmount: data.pendingRevenue,
  })

  return (
    <PhotoPage
      hero={
        <DashboardHero
          name={firstNameOf(user?.name)}
          message={message}
          actions={
            reminders.length > 0 && (
              <>
                <Button variant="white" onClick={focusReminders}>
                  <Send aria-hidden="true" />
                  Préparer les relances
                </Button>
                <Button variant="glass" onClick={() => dispatchCommandNavigation(onNavigate, "invoices", "", "overdue")}>
                  Voir les factures en retard
                </Button>
              </>
            )
          }
        >
          <PeriodMenu range={range} custom={custom} years={years} onChoose={choose} />
        </DashboardHero>
      }
      slab={
        <KpiSlab aria-label="Mes chiffres clés">
          <ReceivableCell own data={data} onNavigate={onNavigate} />
          <CollectedCell own data={data} text={text} onNavigate={onNavigate} />
          <OwnInvoicesCell data={data} text={text} onNavigate={onNavigate} />
          <OwnQuotesCell data={data} onNavigate={onNavigate} />
        </KpiSlab>
      }
    >
      <div className="flex flex-wrap items-start gap-6 pt-6">
        {loadError && (
          <div className="basis-full">
            <DashboardLoadError message={loadError} onRetry={retry} />
          </div>
        )}
        <div className="flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <ActivityChart title="Mes encaissements" scopes={chartScopes(data, range, custom, today)} views={CHART_VIEWS} />
          <RemindersCard id={REMINDERS_ID} reminders={reminders} onNavigate={onNavigate} />
        </div>
        <div className="flex min-w-0 flex-[1_1_336px] flex-col gap-6">
          <TopClientsCard clients={data.topClients} scope={text.scope} />
          <DashboardActivityTimeline title="Mes dernières actions" items={data.activityTimeline} showAuthor={false} />
        </div>
      </div>
    </PhotoPage>
  )
}
