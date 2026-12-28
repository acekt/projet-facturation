import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getAdoptionFunnelData } from "@/lib/kpi/adoptionQueries";
import { AdoptionFunnelView } from "@/components/admin/adoption-funnel-view";

export const metadata: Metadata = {
  title: "Adoption",
  description: "Parcours de démarrage et score de santé des entreprises clientes.",
};

export const instant = false;

async function AdoptionLoader() {
  const data = await getAdoptionFunnelData();
  return <AdoptionFunnelView initialData={data} />;
}

export default function AdminAdoptionPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement de l'adoption" cards={4} />}>
        <AdoptionLoader />
      </Suspense>
    </div>
  );
}
