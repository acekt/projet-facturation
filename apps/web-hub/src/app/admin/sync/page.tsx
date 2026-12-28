import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getDetailedSyncFleet } from "@/lib/kpi/fleetQueries";
import { SyncFleetView } from "@/components/admin/sync-fleet-view";
import { Laptop } from "lucide-react";

export const metadata: Metadata = {
  title: "Postes et synchronisation",
  description: "Postes installés, synchronisations et erreurs.",
};

export const instant = false;

async function SyncFleetLoader() {
  const data = await getDetailedSyncFleet();
  return <SyncFleetView initialData={data} />;
}

export default function AdminSyncPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement des postes" cards={4} />}>
        <SyncFleetLoader />
      </Suspense>
    </div>
  );
}
