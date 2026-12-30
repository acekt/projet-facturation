"use client"

import * as React from "react"
import { ArrowLeftRight, ReceiptText, Send } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { KpiSlab } from "@workspace/ui/components/kpi-slab"
import { PhotoPage } from "@workspace/ui/components/photo-hero"
import { ActivityChart, type ChartView } from "@/components/dashboard/ActivityChart"
import { OutlookCard, PaymentMethodsCard, StockWatchCard, TeamCard, TopClientsCard } from "@/components/dashboard/cards"
import { CopilotCard } from "@/components/dashboard/CopilotCard"
import { DashboardActivityTimeline } from "@/components/dashboard/DashboardActivityTimeline"
import { DashboardHero } from "@/components/dashboard/DashboardHero"
import { DashboardLoadError } from "@/components/dashboard/DashboardLoadError"
import { CollectedCell, ReceivableCell, SpentCell, TreasuryCell } from "@/components/dashboard/kpis"
import { PeriodMenu } from "@/components/dashboard/PeriodMenu"
import { RemindersCard } from "@/components/dashboard/RemindersCard"
import { DashboardSkeleton } from "@/components/dashboard/skeleton"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { useActivityYears } from "@/lib/hooks/useActivityYears"
import { useDashboardMetrics } from "@/lib/hooks/useDashboardMetrics"
import { useStore } from "@/lib/store"
import { getLocalTodayIso } from "@/lib/utils"
import { chartScopes, firstNameOf, heroMessage, overdueReminders, periodText } from "@/lib/utils/dashboard-view"
import { countInWords } from "@/lib/utils/french"

export const REMINDERS_ID = "a-relancer"

const CHART_VIEWS: readonly ChartView[] = [
  {
    id: "cashflow",
    label: "Encaissé et dépensé",
    icon: ArrowLeftRight,
    tone: "turquoise",
    series: [
      { key: "income", label: "Encaissé", tone: "turquoise" },
      { key: "expense", label: "Dépensé", tone: "ambre" },
    ],
    balance: "Solde",
    empty: "Aucune entrée ni sortie d'argent sur cette période.",
  },
  {
    id: "revenue",
    label: "Factures émises",
    icon: ReceiptText,
    tone: "royal",
    series: [{ key: "revenue", label: "Factures émises", tone: "royal" }],
    empty: "Aucune facture émise sur cette période.",
  },
]

/** Amène à la liste des relances et place le clavier sur la première. */
export function focusReminders() {
  const card = document.getElementById(REMINDERS_ID)
  if (!card) return
  const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
  card.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "start" })
  card.querySelector<HTMLButtonElement>("tbody button[aria-label^='Relancer']")?.focus({ preventScroll: true })
}

export function overdueLinkLabel(count: number) {
  return count === 1 ? "Voir la facture" : `Voir les ${countInWords(count)} factures`
}

interface DashboardAdminProps {
  onNavigate: (page: string) => void
  /** Absent : le Copilot n'est pas ouvert à cet utilisateur. */
  onAskCopilot?: (question?: string) => void
}

export function DashboardAdmin({ onNavigate, onAskCopilot }: DashboardAdminProps) {
  const [mounted, setMounted] = React.useState(false)
  React.useEffect(() => setMounted(true), [])

  const user = useStore((state) => state.user)
  const invoices = useStore((state) => state.invoices)
  const creditNotes = useStore((state) => state.creditNotes)
  const years = useActivityYears()
  const { data, loadError, retry, range, custom, choose } = useDashboardMetrics("Les indicateurs n'ont pas pu être actualisés.")

  const today = getLocalTodayIso()
  const reminders = React.useMemo(() => overdueReminders(invoices, creditNotes, today), [invoices, creditNotes, today])

  if (!mounted) return <DashboardSkeleton />

  const text = periodText(range, custom, today)
  const message = heroMessage({
    invoiceCount: invoices.filter((invoice) => !invoice.deletedAt).length,
    overdueCount: reminders.length,
    overdueAmount: reminders.reduce((sum, reminder) => sum + reminder.remaining, 0),
    pendingAmount: data.pendingRevenue,
  })
  const stockAlerts = data.stockMetrics.lowStockCount + data.stockMetrics.outOfStockCount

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
                  {overdueLinkLabel(reminders.length)}
                </Button>
              </>
            )
          }
        >
          <PeriodMenu range={range} custom={custom} years={years} onChoose={choose} />
        </DashboardHero>
      }
      slab={
        <KpiSlab aria-label="Chiffres clés">
          <ReceivableCell data={data} onNavigate={onNavigate} />
          <CollectedCell data={data} text={text} onNavigate={onNavigate} />
          <SpentCell data={data} text={text} onNavigate={onNavigate} />
          <TreasuryCell data={data} onNavigate={onNavigate} />
        </KpiSlab>
      }
    >
      <div className="flex flex-wrap items-start gap-6 pt-6">
        {loadError && (
          <div className="basis-full">
            <DashboardLoadError message={loadError} onRetry={retry} />
          </div>
        )}
        <div className="@container/colonne flex min-w-0 flex-[999_1_560px] flex-col gap-6">
          <ActivityChart title="Encaissements et dépenses" scopes={chartScopes(data, range, custom, today)} views={CHART_VIEWS} />
          <RemindersCard id={REMINDERS_ID} reminders={reminders} onNavigate={onNavigate} />
          <div className="flex flex-col gap-6 @min-[680px]/colonne:flex-row @min-[680px]/colonne:items-start">
            <div className="flex min-w-0 flex-col gap-6 @min-[680px]/colonne:flex-1">
              <TopClientsCard clients={data.topClients} scope={text.scope} />
              <TeamCard team={data.userPerformance} scope={text.scope} />
            </div>
            <div className="min-w-0 @min-[680px]/colonne:flex-1">
              <PaymentMethodsCard
                methods={data.paymentMethods}
                collectionRate={data.forecastMetrics.collectionRate}
                quoteConversionRate={data.forecastMetrics.quoteConversionRate}
                scope={text.scope}
              />
            </div>
          </div>
        </div>
        <div className="flex min-w-0 flex-[1_1_336px] flex-col gap-6">
          {onAskCopilot && (
            <div className="pt-3.5">
              <CopilotCard overdueCount={reminders.length} stockAlerts={stockAlerts} onAsk={onAskCopilot} />
            </div>
          )}
          <OutlookCard data={data} onNavigate={onNavigate} />
          <DashboardActivityTimeline title="Dernières actions" items={data.activityTimeline} onOpenJournal={() => onNavigate("audit")} />
          <StockWatchCard stock={data.stockMetrics} onNavigate={onNavigate} />
        </div>
      </div>
    </PhotoPage>
  )
}
