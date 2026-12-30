import { Suspense } from "react";
import type { Metadata } from "next";
import { ListPageLoading } from "@/components/admin/page-loading";
import { SyncFleetView } from "@/components/admin/sync-fleet-view";
import { getDetailedSyncFleet } from "@/lib/kpi/fleetQueries";

export const metadata: Metadata = {
  title: "Postes et synchronisation",
  description: "Postes installés, synchronisations et erreurs.",
};

export const instant = false;

async function SyncFleetLoader() {
  const data = await getDetailedSyncFleet();
  return <SyncFleetView initialData={data} now={Date.now()} />;
}

export default function AdminSyncPage() {
  return (
    <Suspense fallback={<ListPageLoading />}>
      <SyncFleetLoader />
    </Suspense>
  );
}
