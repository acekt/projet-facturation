"use client"

import * as React from "react"
import { ChevronDown, ChevronRight, CircleCheck, FilePenLine, Package, TrendingUp } from "lucide-react"
import { Badge } from "@workspace/ui/components/badge"
import { IconBubble, InitialsAvatar, type Tone } from "@workspace/ui/components/icon-tile"
import { Meter } from "@workspace/ui/components/meter"
import { ChoiceContent, PopoverHeading, PopoverRow, PopoverRule, choiceClassName } from "@workspace/ui/components/popover-parts"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { CardEmpty, CardLink, SectionCard } from "@/components/features/common/SectionCard"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { formatCurrency, formatNumberOnly } from "@/lib/utils"
import { ACCOUNT_TONE, type DashboardData } from "@/lib/utils/dashboard-view"
import { ledgerAccountOf } from "@/lib/utils/ledger"
import { getStockLevel } from "@/lib/utils/stock-item"

const plural = (count: number) => (count > 1 ? "s" : "")

function RankRow({
  lead,
  title,
  hint,
  amount,
  share,
  tone,
}: {
  lead?: React.ReactNode
  title: string
  hint?: string
  amount: number
  share: number
  tone: Tone
}) {
  return (
    <li className="flex items-center gap-3 py-2">
      {lead}
      <div className="min-w-0 flex-1">
        <p className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 truncate font-semibold text-foreground" title={title}>
            {title}
          </span>
          <span className="shrink-0 font-bold whitespace-nowrap tabular-nums">{formatNumberOnly(amount)}</span>
        </p>
        <Meter share={share} tone={tone} className="mt-1.5" />
        {hint && <p className="pt-1 text-xs text-muted-foreground tabular-nums">{hint}</p>}
      </div>
    </li>
  )
}

export function TopClientsCard({ clients, scope }: { clients: DashboardData["topClients"]; scope: string }) {
  const best = Math.max(1, ...clients.map((client) => client.totalRevenue))
  return (
    <SectionCard title="Meilleurs clients" hint={`Facturé ${scope}, avoirs déduits, en FCFA`}>
      {clients.length === 0 ? (
        <CardEmpty>Aucune facture émise sur cette période.</CardEmpty>
      ) : (
        <ol>
          {clients.map((client, index) => (
            <RankRow
              key={`${client.clientName}-${index}`}
              lead={<InitialsAvatar name={client.clientName} />}
              title={client.clientName || "Client"}
              amount={client.totalRevenue}
              share={(client.totalRevenue / best) * 100}
              tone="royal"
            />
          ))}
        </ol>
      )}
    </SectionCard>
  )
}

/** Un ratio, ou « — » avec sa raison quand il n'y a rien à mesurer (ni 0 %, ni 100 %). */
function Ratio({ label, value, tone, emptyHint }: { label: string; value: number | null; tone: Tone; emptyHint: string }) {
  return (
    <div className="min-w-0 flex-1 basis-36">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="pt-0.5 text-xl font-bold tabular-nums">
        {value === null ? "—" : `${Math.round(value)}\u00a0%`}
      </p>
      {value === null ? <p className="text-xs text-muted-foreground">{emptyHint}</p> : <Meter share={value} tone={tone} className="mt-1.5" />}
    </div>
  )
}

export function PaymentMethodsCard({
  methods,
  collectionRate,
  quoteConversionRate,
  scope,
}: {
  methods: DashboardData["paymentMethods"]
  collectionRate: number | null
  quoteConversionRate: number | null
  scope: string
}) {
  const received = methods.filter((method) => Number(method.amount) > 0)
  const total = received.reduce((sum, method) => sum + Number(method.amount), 0)
  return (
    <SectionCard title="Modes de paiement" hint={`Encaissé ${scope}, en FCFA`}>
      {received.length === 0 ? (
        <CardEmpty>Aucun paiement reçu sur cette période.</CardEmpty>
      ) : (
        <ul>
          {received.map((method) => {
            const share = Number(method.percentage ?? (total > 0 ? (method.amount / total) * 100 : 0))
            return (
              <RankRow
                key={method.method}
                title={method.method}
                hint={`${Math.round(share)}\u00a0%${method.count ? `, ${method.count} paiement${plural(method.count)}` : ""}`}
                amount={method.amount}
                share={share}
                tone={ACCOUNT_TONE[ledgerAccountOf(method.method)]}
              />
            )
          })}
        </ul>
      )}
      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-4 border-t border-border pt-4">
        <Ratio label="Factures recouvrées" value={collectionRate} tone="turquoise" emptyHint="Rien de facturé sur la période" />
        <Ratio label="Devis transformés" value={quoteConversionRate} tone="violet" emptyHint="Aucun devis sur la période" />
      </div>
    </SectionCard>
  )
}

export function TeamCard({ team, scope }: { team: DashboardData["userPerformance"]; scope: string }) {
  const total = team.reduce((sum, member) => sum + Number(member.totalRevenue || 0), 0)
  const documents = team.reduce((sum, member) => sum + Number(member.docsCount || 0), 0)
  return (
    <SectionCard title="Votre équipe" hint={`Factures émises ${scope}, avoirs déduits, en FCFA`}>
      {team.length === 0 ? (
        <CardEmpty>Aucun compte opérateur pour le moment.</CardEmpty>
      ) : (
        <>
          <ul>
            {team.map((member, index) => {
              const name = (member.name || "").trim() || "Utilisateur"
              const share = total > 0 ? Math.round((Number(member.totalRevenue || 0) / total) * 100) : 0
              return (
                <RankRow
                  key={`${name}-${index}`}
                  lead={<InitialsAvatar name={name} />}
                  title={name}
                  hint={`${member.docsCount} facture${plural(member.docsCount)}, ${share}\u00a0% de l'équipe`}
                  amount={member.totalRevenue}
                  share={share}
                  tone="royal"
                />
              )
            })}
          </ul>
          <p className="mt-2 flex items-baseline justify-between gap-3 border-t border-border pt-3">
            <span className="text-muted-foreground">
              Ensemble, {documents} facture{plural(documents)}
            </span>
            <span className="font-bold whitespace-nowrap tabular-nums">{formatCurrency(total)}</span>
          </p>
        </>
      )}
    </SectionCard>
  )
}

export function StockWatchCard({ stock, onNavigate }: { stock: DashboardData["stockMetrics"]; onNavigate: (page: string) => void }) {
  const items = stock.lowStockItems.filter((item) => getStockLevel(item) !== "in_stock")
  return (
    <SectionCard title="Stock à surveiller" action={<CardLink onClick={() => onNavigate("stock")}>Gérer le stock</CardLink>}>
      {items.length === 0 ? (
        <CardEmpty icon={<IconBubble icon={CircleCheck} tone="turquoise" />}>
          {stock.trackedCount > 0 ? "Aucun article en rupture ou sous son seuil." : "Aucun article suivi en stock pour le moment."}
        </CardEmpty>
      ) : (
        <ul>
          {items.map((item) => {
            const out = getStockLevel(item) === "out_of_stock"
            const name = item.physicalTitle || item.name
            return (
              <li key={item.id} className="flex items-center gap-3 border-t border-border py-2.5 first:border-t-0">
                <IconBubble icon={Package} tone={out ? "corail" : "ambre"} />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 leading-snug font-semibold break-words" title={name}>
                    {name}
                  </p>
                  <p className="text-sm text-muted-foreground tabular-nums">
                    Il en reste {formatNumberOnly(item.stockQuantity)}, seuil {formatNumberOnly(item.minStockAlert)}
                  </p>
                </div>
                <Badge variant={out ? "destructive" : "warning"}>{out ? "Rupture" : "Stock faible"}</Badge>
              </li>
            )
          })}
        </ul>
      )}
    </SectionCard>
  )
}

/** Ce qui va se transformer en argent : devis en cours, encaissements attendus, stock. */
export function OutlookCard({ data, onNavigate }: { data: DashboardData; onNavigate: (page: string) => void }) {
  const { quotesPipelineAmount: quotes, forecastMetrics: forecast, stockMetrics: stock, ledgerSummary } = data
  const alerts = stock.lowStockCount + stock.outOfStockCount
  const expected = forecast.expectedInflows30d + forecast.weightedQuotesPipeline
  const treasury = data.cashPosition?.total ?? forecast.projectedNetCash30d - expected + ledgerSummary.averageMonthlyExpenses
  const opens = <ChevronRight aria-hidden="true" className="size-[17px] shrink-0 text-muted-foreground" />
  return (
    <SectionCard title="À suivre" className="px-3.5 pb-3 [&>div:first-child]:px-2.5">
      <button type="button" className={choiceClassName} onClick={() => dispatchCommandNavigation(onNavigate, "quotes", "", "pending")}>
        <ChoiceContent
          icon={FilePenLine}
          tone="violet"
          title={`${quotes.count} devis en attente`}
          hint={quotes.count > 0 ? `${formatCurrency(quotes.ttc)} TTC` : "Aucune réponse client attendue"}
          end={opens}
        />
      </button>
      <Popover>
        <PopoverTrigger asChild>
          <button type="button" className={choiceClassName}>
            <ChoiceContent
              icon={TrendingUp}
              tone="turquoise"
              title={`${formatCurrency(expected)} attendus`} hint="Dans les 30 prochains jours"
              end={<ChevronDown aria-hidden="true" className="size-[17px] shrink-0 text-muted-foreground" />}
            />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[344px]">
          <PopoverHeading title="Trésorerie prévue dans 30 jours" />
          <PopoverRow label="Trésorerie aujourd'hui" value={formatNumberOnly(treasury)} />
          <PopoverRow label="Factures à échéance" value={`+ ${formatNumberOnly(forecast.expectedInflows30d)}`} />
          <PopoverRow label="Devis en attente, comptés à 35&nbsp;%" value={`+ ${formatNumberOnly(forecast.weightedQuotesPipeline)}`} />
          <PopoverRow label="Dépenses d'un mois moyen" value={`− ${formatNumberOnly(ledgerSummary.averageMonthlyExpenses)}`} />
          <PopoverRule />
          <PopoverRow strong label="Solde prévu" value={formatCurrency(forecast.projectedNetCash30d)} />
        </PopoverContent>
      </Popover>
      <button type="button" className={choiceClassName} onClick={() => onNavigate("stock")}>
        <ChoiceContent
          icon={Package}
          tone="ambre"
          title={`${formatCurrency(stock.totalStockValue)} en stock`}
          hint={`${stock.trackedCount} article${plural(stock.trackedCount)} suivi${plural(stock.trackedCount)}${alerts > 0 ? `, ${alerts} à refaire` : ""}`}
          end={opens}
        />
      </button>
    </SectionCard>
  )
}
