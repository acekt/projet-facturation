"use client"

import * as React from "react"
import { ArrowDownLeft, ArrowUpRight, FilePenLine, HandCoins, ReceiptText, Wallet } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { KpiCell, Sparkline, SplitBar } from "@workspace/ui/components/kpi-slab"
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { AnimatedNumber } from "@/lib/hooks/useAnimatedNumber"
import { formatCurrency, formatNumberOnly } from "@/lib/utils"
import { compareWith, joinLabels, treasuryParts, trendPoints, type DashboardData, type PeriodText } from "@/lib/utils/dashboard-view"

interface KpiProps {
  data: DashboardData
  text: PeriodText
  onNavigate: (page: string) => void
}

const plural = (count: number) => (count > 1 ? "s" : "")
const Amount = ({ value }: { value: number }) => <AnimatedNumber value={value} formatter={formatNumberOnly} />
const signed = (value: number) => (value < 0 ? `− ${formatNumberOnly(-value)}` : formatNumberOnly(value))

/** Écart avec la période précédente, ou `null` sans période comparable. `better` : le sens à écrire en couleur. */
function comparisonNote(current: number, previous: number | null | undefined, text: PeriodText, better?: "up"): React.ReactNode {
  const comparison = compareWith(current, previous, text.than)
  if (!comparison || comparison.direction === "same") return comparison?.text ?? null
  return (
    <>
      <strong className={better === comparison.direction ? "font-semibold text-turquoise-ink" : "font-semibold text-foreground"}>
        {formatNumberOnly(comparison.difference)}
      </strong>{" "}
      {comparison.text}
    </>
  )
}

function DetailButton({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <Button variant="secondary" className="mt-3 w-full" onClick={onClick}>
      {children}
    </Button>
  )
}

export function ReceivableCell({ data, onNavigate, own = false }: Omit<KpiProps, "text"> & { own?: boolean }) {
  const { pendingRevenue, overdueRevenue, forecastMetrics } = data
  const onTime = Math.max(0, pendingRevenue - overdueRevenue)
  return (
    <KpiCell
      icon={HandCoins}
      tone="royal"
      label="À recevoir"
      value={<Amount value={pendingRevenue} />}
      unit="FCFA"
      visual={<SplitBar parts={[{ value: overdueRevenue, tone: "corail" }, { value: onTime, tone: "royal" }]} />}
      note={
        overdueRevenue > 0 ? (
          <>
            dont <strong className="font-semibold text-corail-ink">{formatNumberOnly(overdueRevenue)} en retard</strong>
          </>
        ) : pendingRevenue > 0 ? (
          "Rien en retard"
        ) : (
          "Tout est encaissé"
        )
      }
      detail={
        <>
          <PopoverHeading title="Ce qu'on vous doit" hint={own ? "Le reste à payer de vos factures, toutes périodes." : "Le reste à payer de toutes les factures émises, toutes périodes."} />
          <PopoverRow dot="corail" label="Échéance dépassée" value={formatNumberOnly(overdueRevenue)} />
          <PopoverRow dot="royal" label="Pas encore échu" value={formatNumberOnly(onTime)} />
          <PopoverRule />
          <PopoverRow strong label="Total" value={formatCurrency(pendingRevenue)} />
          <PopoverRow label="Attendu dans les 30 jours" value={formatNumberOnly(forecastMetrics.expectedInflows30d)} />
          <DetailButton onClick={() => dispatchCommandNavigation(onNavigate, "invoices", "", "unpaid_any")}>Voir les factures à encaisser</DetailButton>
        </>
      }
    />
  )
}

export function CollectedCell({ data, text, onNavigate, own = false }: KpiProps & { own?: boolean }) {
  const { totalRevenue, previousRevenue, paymentMethods, paidCount } = data
  const received = paymentMethods.filter((method) => Number(method.amount) > 0)
  return (
    <KpiCell
      icon={ArrowDownLeft}
      tone="turquoise"
      label={`Encaissé ${text.scope}`}
      value={<Amount value={totalRevenue} />}
      unit="FCFA"
      visual={<Sparkline tone="turquoise" values={trendPoints(data).map((point) => Number(point.collected ?? point.income) || 0)} />}
      note={
        comparisonNote(totalRevenue, previousRevenue, text, "up") ?? `${paidCount} facture${plural(paidCount)} soldée${plural(paidCount)}`
      }
      detail={
        <>
          <PopoverHeading title={`Encaissé ${text.scope}`} hint={own ? "Les paiements reçus sur vos factures, hors factures annulées." : "Les paiements reçus de vos clients, hors factures annulées."} />
          {received.map((method) => (
            <PopoverRow key={method.method} label={method.method} value={formatNumberOnly(method.amount)} />
          ))}
          {received.length === 0 && <p className="py-1.5 text-muted-foreground">Aucun paiement reçu sur cette période.</p>}
          <PopoverRule />
          <PopoverRow strong label="Total" value={formatCurrency(totalRevenue)} />
          {text.previous && previousRevenue !== null && previousRevenue !== undefined && <PopoverRow label={text.previous} value={formatNumberOnly(previousRevenue)} />}
          <DetailButton onClick={() => onNavigate("invoices")}>Ouvrir les factures</DetailButton>
        </>
      }
    />
  )
}

export function SpentCell({ data, text, onNavigate }: KpiProps) {
  const { ledgerSummary, previousExpenses } = data
  const balance = ledgerSummary.totalIn - ledgerSummary.totalOut
  return (
    <KpiCell
      icon={ArrowUpRight}
      tone="ambre"
      label={`Dépensé ${text.scope}`}
      value={<Amount value={ledgerSummary.totalOut} />}
      unit="FCFA"
      visual={<Sparkline tone="ambre" values={trendPoints(data).map((point) => Number(point.expense) || 0)} />}
      note={
        comparisonNote(ledgerSummary.totalOut, previousExpenses, text) ??
        `${formatNumberOnly(ledgerSummary.averageMonthlyExpenses)} par mois en moyenne`
      }
      detail={
        <>
          <PopoverHeading title={`Le livre des comptes ${text.scope}`} hint="Paiements des clients, autres recettes et dépenses." />
          <PopoverRow dot="turquoise" label="Entrées" value={formatNumberOnly(ledgerSummary.totalIn)} />
          <PopoverRow dot="ambre" label="Sorties" value={`− ${formatNumberOnly(ledgerSummary.totalOut)}`} />
          <PopoverRule />
          <PopoverRow strong label="Solde de la période" value={signed(balance)} />
          {text.previous && previousExpenses !== null && previousExpenses !== undefined && <PopoverRow label={`${text.previous}, dépensé`} value={formatNumberOnly(previousExpenses)} />}
          <PopoverRow label="Dépense moyenne par mois" value={formatNumberOnly(ledgerSummary.averageMonthlyExpenses)} />
          <DetailButton onClick={() => onNavigate("ledger")}>Ouvrir le livre des comptes</DetailButton>
        </>
      }
    />
  )
}

export function TreasuryCell({ data, onNavigate }: Omit<KpiProps, "text">) {
  const { cashPosition, ledgerSummary } = data
  // Une réponse d'une version antérieure, encore en cache, n'a que le solde de la période.
  const total = cashPosition?.total ?? ledgerSummary.netTreasury
  const parts = treasuryParts(cashPosition?.byMethod)
  return (
    <KpiCell
      icon={Wallet}
      tone="violet"
      label="Trésorerie"
      value={<Amount value={total} />}
      unit="FCFA"
      align="end"
      visual={<SplitBar parts={parts.length > 0 ? parts : [{ value: Math.max(0, total), tone: "violet" }]} />}
      note={total < 0 ? <strong className="font-semibold text-corail-ink">Plus de sorties que d&apos;entrées</strong> : parts.length > 0 ? joinLabels(parts.map((part) => part.label)) : "Aujourd'hui, toutes écritures"}
      detail={
        <>
          <PopoverHeading title="L'argent disponible" hint="Toutes les entrées moins toutes les sorties du livre des comptes, à ce jour." />
          {parts.map((part) => (
            <PopoverRow key={part.account} dot={part.tone} label={part.label} value={signed(part.value)} />
          ))}
          <PopoverRule />
          <PopoverRow strong label="Total" value={`${signed(total)} FCFA`} />
          <DetailButton onClick={() => onNavigate("ledger")}>Ouvrir le livre des comptes</DetailButton>
        </>
      }
    />
  )
}

/** Opérateur : ses factures de la période, par état de paiement. */
export function OwnInvoicesCell({ data, text, onNavigate }: KpiProps) {
  // Les nombres « payées en partie » et « aucun paiement » couvrent toutes les périodes : ils ne s'additionnent pas ici.
  const { paidCount, totalInvoicesCount: total, partiallyPaidCount, unpaidCount } = data
  const open = Math.max(0, total - paidCount)
  return (
    <KpiCell
      icon={ReceiptText}
      tone="ambre"
      label={`Mes factures ${text.scope}`}
      value={<AnimatedNumber value={total} />}
      visual={
        <SplitBar
          parts={[
            { value: paidCount, tone: "turquoise" },
            { value: open, tone: "ambre" },
          ]}
        />
      }
      note={total === 0 ? "Aucune facture émise" : `${paidCount} soldée${plural(paidCount)}, ${open} à encaisser`}
      detail={
        <>
          <PopoverHeading title={`Mes factures émises ${text.scope}`} />
          <PopoverRow dot="turquoise" label="Soldées" value={paidCount} />
          <PopoverRow dot="ambre" label="À encaisser" value={open} />
          <PopoverRule />
          <p className="pt-1 pb-0.5 font-semibold">À encaisser, toutes périodes</p>
          <PopoverRow label="Payées en partie" value={partiallyPaidCount} />
          <PopoverRow label="Aucun paiement reçu" value={unpaidCount} />
          <DetailButton onClick={() => onNavigate("invoices")}>Ouvrir les factures</DetailButton>
        </>
      }
    />
  )
}

export function OwnQuotesCell({ data, onNavigate }: Omit<KpiProps, "text">) {
  const { count, ttc, ht } = data.quotesPipelineAmount
  return (
    <KpiCell
      icon={FilePenLine}
      tone="violet"
      label="Mes devis en attente"
      value={<AnimatedNumber value={count} />}
      align="end"
      visual={<SplitBar parts={[{ value: count, tone: "violet" }]} />}
      note={count > 0 ? `${formatCurrency(ttc)} TTC` : "Aucune réponse attendue"}
      detail={
        <>
          <PopoverHeading title="Mes devis en attente" hint="Envoyés et encore valables : une réponse du client est attendue." />
          <PopoverRow label="Montant hors taxes" value={formatCurrency(ht)} />
          <PopoverRow strong label="Montant TTC" value={formatCurrency(ttc)} />
          <DetailButton onClick={() => dispatchCommandNavigation(onNavigate, "quotes", "", "pending")}>Voir ces devis</DetailButton>
        </>
      }
    />
  )
}
