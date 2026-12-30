import { Suspense } from "react";
import type { Metadata } from "next";
import { FinanceOverviewView } from "@/components/admin/finance-overview-view";
import { ListPageLoading } from "@/components/admin/page-loading";
import { getFinancialOverview } from "@/lib/kpi/financeQueries";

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
    <Suspense fallback={<ListPageLoading />}>
      <FinanceLoader />
    </Suspense>
  );
}
