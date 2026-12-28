"use client";

import Link from "next/link";
import { AlertCircle, ArrowRight, CreditCard, FileText, Percent, Receipt, Repeat, TrendingUp, Wallet } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { EmptyRow, ExportButton, RefreshButton } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { RevenueTrendChart } from "@/components/admin/overview-charts";
import { HubPageHeader } from "@/components/admin/page-header";
import { RecoveryMeter } from "@/components/admin/recovery-meter";
import { downloadCsv, formatFcfa, formatLongDate, formatNumber, formatPercent, formatShortDay, plural } from "@/lib/format";
import type { FinancialOverviewData } from "@/lib/kpi/financeQueries";

export function FinanceOverviewView({ initialData }: { initialData: FinancialOverviewData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, topTenants, paymentMethods, timeSeries } = initialData;
  const paymentsCount = paymentMethods.reduce((sum, p) => sum + p.count, 0);

  const exportCsv = () =>
    downloadCsv("finance", ["Rubrique", "Libellé", "Formule", "Nombre", "Facturé FCFA", "Encaissé FCFA", "Reste dû FCFA", "Taux ou part %"], [
      ["Synthèse", "Toutes les entreprises", "", summary.invoicesCount, summary.totalInvoicedXaf, summary.totalPaidXaf, summary.outstandingXaf, summary.recoveryRate],
      ["Synthèse", "Factures en retard", "", summary.overdueInvoicesCount, "", "", summary.overdueXaf, ""],
      ["Synthèse", "Devis en attente", "", summary.pendingQuotesCount, summary.pendingQuotesXaf, "", "", ""],
      ["Synthèse", "Abonnements mensuels", "", "", summary.mrrEstimateXaf, "", "", ""],
      ...topTenants.map((t) => ["Entreprise", t.tenantName, t.planName, t.invoicesCount, t.invoicedXaf, t.paidXaf, t.outstandingXaf, t.recoveryRate]),
      ...paymentMethods.map((p) => ["Mode de règlement", p.label, "", p.count, "", p.totalXaf, "", p.percentage]),
    ]);

  return (
    <div className="space-y-6">
      <HubPageHeader
        icon={Wallet}
        title="Finance"
        description="Ce que les entreprises clientes ont facturé, encaissé et doivent encore recevoir. Brouillons et factures annulées exclus, avoirs déduits."
      >
        <RefreshButton />
        <ExportButton onClick={exportCsv} disabled={topTenants.length === 0} />
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        <KpiCard
          title="Facturé"
          value={formatFcfa(summary.totalInvoicedXaf)}
          variant="indigo"
          icon={<Receipt className="h-4 w-4" aria-hidden="true" />}
          description={`${plural(summary.invoicesCount, "facture émise", "factures émises")}, dont ${plural(summary.paidInvoicesCount, "soldée")}`}
        />
        <KpiCard
          title="Encaissé"
          value={formatFcfa(summary.totalPaidXaf)}
          variant="emerald"
          icon={<CreditCard className="h-4 w-4" aria-hidden="true" />}
          description={plural(paymentsCount, "règlement enregistré", "règlements enregistrés")}
        />
        <KpiCard
          title="Reste dû"
          value={formatFcfa(summary.outstandingXaf)}
          variant={summary.overdueInvoicesCount > 0 ? "amber" : "default"}
          icon={<AlertCircle className="h-4 w-4" aria-hidden="true" />}
          description={
            summary.overdueInvoicesCount > 0
              ? `Dont ${formatFcfa(summary.overdueXaf)} en retard (${plural(summary.overdueInvoicesCount, "facture")})`
              : "Aucune facture en retard"
          }
        />
        <KpiCard
          title="Taux de recouvrement"
          value={formatPercent(summary.recoveryRate)}
          variant={summary.recoveryRate === null || summary.recoveryRate >= 80 ? "emerald" : summary.recoveryRate >= 60 ? "amber" : "rose"}
          icon={<Percent className="h-4 w-4" aria-hidden="true" />}
          description={summary.recoveryRate === null ? "Aucune facture émise" : "Part du montant facturé déjà réglée"}
        />
        <KpiCard
          title="Devis en attente"
          value={formatFcfa(summary.pendingQuotesXaf)}
          variant="default"
          icon={<FileText className="h-4 w-4" aria-hidden="true" />}
          description={`${plural(summary.pendingQuotesCount, "devis", "devis")} ni converti, ni refusé, ni expiré`}
        />
        <KpiCard
          title="Abonnements Facturier par mois"
          value={formatFcfa(summary.mrrEstimateXaf)}
          variant="blue"
          icon={<Repeat className="h-4 w-4" aria-hidden="true" />}
          description="Entreprises clientes en cours ; essais exclus, formules annuelles ramenées au mois"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <RevenueTrendChart
          className="lg:col-span-2"
          days={timeSeries.length}
          data={timeSeries.map((p) => ({ label: formatShortDay(p.date), title: formatLongDate(p.date), invoiced: p.invoicedXaf, paid: p.paidXaf }))}
        />

        <section className="p-5 rounded-xl bg-card border border-border shadow-sm flex flex-col gap-4">
          <div>
            <h2 className="text-base font-bold text-foreground flex items-center gap-2">
              <CreditCard className="h-4 w-4 text-primary" aria-hidden="true" />
              Modes de règlement
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">Répartition de tous les règlements enregistrés</p>
          </div>
          {paymentMethods.length === 0 ? (
            <p className="py-12 text-center text-xs text-muted-foreground">Aucun règlement enregistré.</p>
          ) : (
            <ul className="space-y-3">
              {paymentMethods.map((pm) => (
                <li key={pm.method} className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <span className="font-medium text-foreground">{pm.label}</span>
                    <span className="tabular-nums text-foreground">
                      {formatFcfa(pm.totalXaf)} <span className="text-muted-foreground">({formatPercent(pm.percentage)})</span>
                    </span>
                  </div>
                  <div className="w-full bg-secondary h-1.5 rounded-full overflow-hidden" aria-hidden="true">
                    <div className="bg-primary h-full rounded-full" style={{ width: `${Math.min(100, pm.percentage)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-foreground flex items-center gap-2">
            <TrendingUp className="h-4 w-4 text-primary" aria-hidden="true" />
            Entreprises qui facturent le plus
          </h2>
          <p className="text-xs text-muted-foreground">Dix premières, classées par montant facturé</p>
        </div>
        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Formule</th>
                  <th className={TABLE.thRight}>Factures</th>
                  <th className={TABLE.thRight}>Facturé</th>
                  <th className={TABLE.thRight}>Encaissé</th>
                  <th className={TABLE.thRight}>Reste dû</th>
                  <th className={TABLE.th}>Recouvrement</th>
                  <th className={TABLE.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {topTenants.map((t, i) => (
                  <tr key={t.tenantId} className={TABLE.row}>
                    <td className={TABLE.td}>
                      <span className="inline-block w-6 tabular-nums text-muted-foreground">{i + 1}.</span>
                      <Link href={`/admin/tenants/${t.tenantId}`} className="font-semibold text-foreground hover:text-primary hover:underline">
                        {t.tenantName}
                      </Link>
                    </td>
                    <td className={`${TABLE.td} text-muted-foreground`}>{t.planName}</td>
                    <td className={TABLE.tdRight}>{formatNumber(t.invoicesCount)}</td>
                    <td className={`${TABLE.tdRight} font-semibold`}>{formatFcfa(t.invoicedXaf)}</td>
                    <td className={TABLE.tdRight}>{formatFcfa(t.paidXaf)}</td>
                    <td className={TABLE.tdRight}>{formatFcfa(t.outstandingXaf)}</td>
                    <td className={TABLE.td}><RecoveryMeter rate={t.recoveryRate} className="w-28" /></td>
                    <td className={TABLE.tdRight}>
                      <Button asChild variant="outline" size="sm" className="text-xs h-7 px-2.5">
                        <Link href={`/admin/tenants/${t.tenantId}`} aria-label={`Ouvrir la fiche de ${t.tenantName}`}>
                          Fiche
                          <ArrowRight className="h-3 w-3" aria-hidden="true" />
                        </Link>
                      </Button>
                    </td>
                  </tr>
                ))}
                {topTenants.length === 0 && <EmptyRow colSpan={8}>Aucune facture émise pour le moment.</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
}
