import { Suspense } from "react";
import type { Metadata } from "next";
import { LicencesManagementView } from "@/components/admin/licences-management-view";
import { ListPageLoading } from "@/components/admin/page-loading";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";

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
    <Suspense fallback={<ListPageLoading />}>
      <LicencesLoader />
    </Suspense>
  );
}
