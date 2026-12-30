import { Suspense } from "react";
import type { Metadata } from "next";
import { AdoptionFunnelView } from "@/components/admin/adoption-funnel-view";
import { ListPageLoading } from "@/components/admin/page-loading";
import { getAdoptionFunnelData } from "@/lib/kpi/adoptionQueries";

export const metadata: Metadata = {
  title: "Adoption",
  description: "Parcours de démarrage et score de santé des entreprises clientes.",
};

export const instant = false;

async function AdoptionLoader() {
  const data = await getAdoptionFunnelData();
  return <AdoptionFunnelView initialData={data} now={Date.now()} />;
}

export default function AdminAdoptionPage() {
  return (
    <Suspense fallback={<ListPageLoading />}>
      <AdoptionLoader />
    </Suspense>
  );
}
