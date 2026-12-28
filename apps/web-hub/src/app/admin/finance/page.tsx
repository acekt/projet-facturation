import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getFinancialOverview } from "@/lib/kpi/financeQueries";
import { FinanceOverviewView } from "@/components/admin/finance-overview-view";

export const metadata: Metadata = {
  title: "Finance",
  description: "Montants facturés, encaissés et restant dus des entreprises clientes.",
};

export const instant = false;

async function FinanceLoader() {
  const data = await getFinancialOverview();
  return <FinanceOverviewView initialData={data} />;
}

export default function AdminFinancePage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement de la finance" cards={6} />}>
        <FinanceLoader />
      </Suspense>
    </div>
  );
}
