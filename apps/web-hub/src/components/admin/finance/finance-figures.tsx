"use client";

import { FileClock, HandCoins, Hourglass, ReceiptText } from "lucide-react";
import { KpiCell, KpiSlab, Sparkline, SplitBar } from "@workspace/ui/components/kpi-slab";
import { Meter } from "@workspace/ui/components/meter";
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts";
import { formatFcfa, formatNumber, formatPercent, plural } from "@/lib/format";
import type { FinancialOverviewData } from "@/lib/kpi/financeQueries";

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** Ce que toutes les entreprises ont facturé, encaissé et attendent encore. */
export function FinanceFigures({ summary, paymentMethods, timeSeries }: Omit<FinancialOverviewData, "topTenants">) {
  const { totalInvoicedXaf, totalPaidXaf, outstandingXaf, overdueXaf, recoveryRate, invoicesCount, paidInvoicesCount, overdueInvoicesCount, pendingQuotesCount, pendingQuotesXaf } = summary;
  const payments = sum(paymentMethods.map((m) => m.count));
  return (
    <KpiSlab flat aria-label="Chiffres clés">
      <KpiCell
        icon={ReceiptText}
        tone="royal"
        label="Facturé"
        value={formatNumber(totalInvoicedXaf)}
        unit="FCFA"
        visual={<Sparkline values={timeSeries.map((d) => d.invoicedXaf)} tone="royal" />}
        note={invoicesCount === 0 ? "Aucune facture émise" : plural(invoicesCount, "facture émise", "factures émises")}
        detail={
          <>
            <PopoverHeading title="Facturé par les entreprises" hint="Depuis le début, sans les brouillons ni les factures annulées, avoirs déduits. La courbe montre les 30 derniers jours." />
            <PopoverRow label="Factures émises" value={formatNumber(invoicesCount)} />
            <PopoverRow label="Dont soldées" value={formatNumber(paidInvoicesCount)} />
            <PopoverRule />
            <PopoverRow strong label="Sur 30 jours" value={formatFcfa(sum(timeSeries.map((d) => d.invoicedXaf)))} />
          </>
        }
      />
      <KpiCell
        icon={HandCoins}
        tone="turquoise"
        label="Encaissé"
        value={formatNumber(totalPaidXaf)}
        unit="FCFA"
        visual={<Meter share={recoveryRate ?? 0} tone="turquoise" className="my-[13px] h-2 bg-turquoise-soft" />}
        note={recoveryRate === null ? "Aucune facture émise" : `${formatPercent(recoveryRate)} du facturé est réglé`}
        detail={
          <>
            <PopoverHeading title="Encaissé par les entreprises" hint="Règlements enregistrés sur les factures émises." />
            <PopoverRow label="Règlements" value={formatNumber(payments)} />
            <PopoverRow label="Règlement moyen" value={payments > 0 ? formatFcfa(totalPaidXaf / payments) : "Aucun"} />
            <PopoverRule />
            <PopoverRow strong label="Sur 30 jours" value={formatFcfa(sum(timeSeries.map((d) => d.paidXaf)))} />
          </>
        }
      />
      <KpiCell
        icon={Hourglass}
        tone="ambre"
        label="Reste dû"
        value={formatNumber(outstandingXaf)}
        unit="FCFA"
        visual={<SplitBar parts={[{ value: overdueXaf, tone: "corail" }, { value: Math.max(0, outstandingXaf - overdueXaf), tone: "ambre" }]} />}
        note={overdueInvoicesCount > 0 ? `${plural(overdueInvoicesCount, "facture")} en retard` : "Rien en retard"}
        detail={
          <>
            <PopoverHeading title="Ce que les clients doivent encore" hint="Une facture est en retard le lendemain de son échéance." />
            <PopoverRow dot="corail" label={`En retard (${plural(overdueInvoicesCount, "facture")})`} value={formatFcfa(overdueXaf)} />
            <PopoverRow dot="ambre" label="Pas encore échu" value={formatFcfa(Math.max(0, outstandingXaf - overdueXaf))} />
            <PopoverRule />
            <PopoverRow strong label="Total" value={formatFcfa(outstandingXaf)} />
          </>
        }
      />
      <KpiCell
        icon={FileClock}
        tone="violet"
        label="Devis en attente"
        value={formatNumber(pendingQuotesXaf)}
        unit="FCFA"
        align="end"
        visual={<SplitBar parts={[{ value: pendingQuotesXaf, tone: "violet" }]} />}
        note={pendingQuotesCount === 0 ? "Aucun devis" : plural(pendingQuotesCount, "devis", "devis")}
        detail={
          <>
            <PopoverHeading title="Devis encore ouverts" hint="Ni convertis en facture, ni refusés, ni expirés. Les brouillons ne comptent pas." />
            <PopoverRow label="Devis" value={formatNumber(pendingQuotesCount)} />
            <PopoverRow label="Devis moyen" value={pendingQuotesCount > 0 ? formatFcfa(pendingQuotesXaf / pendingQuotesCount) : "Aucun"} />
          </>
        }
      />
    </KpiSlab>
  );
}
