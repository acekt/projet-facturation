import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";
import { LicencesManagementView } from "@/components/admin/licences-management-view";

export const metadata: Metadata = {
  title: "Formules et licences",
  description: "Catalogue des formules, quotas et échéances des licences.",
};

export const instant = false;

async function LicencesLoader() {
  const data = await getPlansAndLicences();
  return <LicencesManagementView initialData={data} />;
}

export default function AdminLicencesPage() {
  return (
    <div className="space-y-6">
      <Suspense fallback={<HubPageSkeleton label="Chargement des formules et licences" cards={4} />}>
        <LicencesLoader />
      </Suspense>
    </div>
  );
}
