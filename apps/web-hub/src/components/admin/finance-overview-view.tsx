"use client";

import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow } from "@workspace/ui/components/data-table";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { cn } from "@workspace/ui/lib/utils";
import { FacturierRevenueCard, PaymentMethodsCard } from "@/components/admin/finance/finance-cards";
import { FinanceFigures } from "@/components/admin/finance/finance-figures";
import { HubPage } from "@/components/admin/hub-page";
import { ExportButton, ListPanel, RefreshButton } from "@/components/admin/list-controls";
import { MoneyChart } from "@/components/admin/money-chart";
import { RecoveryMeter } from "@/components/admin/recovery-meter";
import { downloadCsv, formatFcfa, formatLongDate, formatPercent, formatShortDay, plural } from "@/lib/format";
import type { FinancialOverviewData, TopTenantRevenue } from "@/lib/kpi/financeQueries";

const COLUMN = {
  recovery: "hidden @min-[620px]/liste:table-cell",
  paid: "hidden @min-[820px]/liste:table-cell",
  due: "hidden @min-[960px]/liste:table-cell",
};

function TopTenants({ tenants }: { tenants: TopTenantRevenue[] }) {
  return (
    <ListPanel>
      <div className="px-6 pt-5 pb-2">
        <h2 className="title-card">Entreprises qui facturent le plus</h2>
        <p className="text-sm text-muted-foreground">Les dix premières, par montant facturé.</p>
      </div>
      {tenants.length === 0 ? (
        <EmptyState icon={ReceiptText} title="Aucune facture émise" description="Le classement apparaît dès qu'une entreprise émet une facture et synchronise son poste." />
      ) : (
        <DataTable variant="list" aria-label="Entreprises qui facturent le plus">
          <DataTableHead>
            <tr>
              <DataTableHeaderCell>Entreprise</DataTableHeaderCell>
              <DataTableHeaderCell align="right">Facturé</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className={COLUMN.paid}>Encaissé</DataTableHeaderCell>
              <DataTableHeaderCell align="right" className={COLUMN.due}>Reste dû</DataTableHeaderCell>
              <DataTableHeaderCell className={COLUMN.recovery}>Déjà réglé</DataTableHeaderCell>
            </tr>
          </DataTableHead>
          <DataTableBody onKeyDown={moveBetweenRows}>
            {tenants.map((t) => (
              <DataTableRow key={t.tenantId}>
                <LeadCell
                  media={<InitialsAvatar name={t.tenantName} />}
                  title={t.tenantName}
                  titleText={t.tenantName}
                  subtitle={`${t.planName}, ${plural(t.invoicesCount, "facture")}`}
                  link={<Link href={`/admin/tenants/${t.tenantId}`} prefetch={false} />}
                />
                <DataTableCell align="right" className="text-[15px] font-bold whitespace-nowrap tabular-nums">{formatFcfa(t.invoicedXaf)}</DataTableCell>
                <DataTableCell align="right" className={cn(COLUMN.paid, "whitespace-nowrap tabular-nums")}>{formatFcfa(t.paidXaf)}</DataTableCell>
                <DataTableCell align="right" className={cn(COLUMN.due, "whitespace-nowrap tabular-nums")}>{formatFcfa(t.outstandingXaf)}</DataTableCell>
                <DataTableCell className={COLUMN.recovery}><RecoveryMeter rate={t.recoveryRate} className="w-28" /></DataTableCell>
              </DataTableRow>
            ))}
          </DataTableBody>
        </DataTable>
      )}
    </ListPanel>
  );
}

export function FinanceOverviewView({ initialData }: { initialData: FinancialOverviewData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, topTenants, paymentMethods, timeSeries } = initialData;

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
    <HubPage>
      <PageHeader
        illustration="pieces"
        title="Finance"
        description={
          summary.recoveryRate === null
            ? "Ce que les entreprises clientes facturent et encaissent. Aucune facture émise pour le moment."
            : `${formatPercent(summary.recoveryRate)} de ce que les entreprises ont facturé est déjà réglé.`
        }
        actions={
          <>
            <RefreshButton />
            <ExportButton onClick={exportCsv} disabled={topTenants.length === 0} />
          </>
        }
      />
      <FinanceFigures summary={summary} paymentMethods={paymentMethods} timeSeries={timeSeries} />
      <div className="flex flex-wrap items-start gap-5">
        <div className="flex min-w-0 flex-[999_1_540px] flex-col gap-5">
          <MoneyChart days={timeSeries.map((p) => ({ label: formatShortDay(p.date), title: formatLongDate(p.date), invoiced: p.invoicedXaf, paid: p.paidXaf }))} />
          <TopTenants tenants={topTenants} />
        </div>
        <div className="flex min-w-0 flex-[1_1_336px] flex-col gap-5">
          <PaymentMethodsCard methods={paymentMethods} />
          <FacturierRevenueCard mrrXaf={summary.mrrEstimateXaf} />
        </div>
      </div>
    </HubPage>
  );
}
