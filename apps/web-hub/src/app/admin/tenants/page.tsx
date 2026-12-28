import { Suspense } from "react";
import type { Metadata } from "next";
import { HubPageSkeleton } from "@/components/admin/page-skeleton";
import { TenantsTable } from "@/components/admin/tenants-table";
import { TRIAL_PLAN_CODE } from "@/lib/constants";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";
import { getTenantsList } from "@/lib/kpi/tenant360";

export const metadata: Metadata = {
  title: "Entreprises",
  description: "Entreprises clientes de Facturier : statut, échéance, formule, postes et utilisateurs.",
};

export const instant = false;

async function TenantsLoader() {
  const [tenants, catalog] = await Promise.all([getTenantsList(), getPlansAndLicences()]);
  // Audit 24/12 (H5) : le formulaire de création ne proposait qu'un faux « Starter » ; il liste les formules actives.
  const plans = catalog.plans.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name, isTrial: p.code === TRIAL_PLAN_CODE }));
  return <TenantsTable initialTenants={tenants} plans={plans} />;
}

export default function AdminTenantsPage() {
  return (
    <Suspense fallback={<HubPageSkeleton label="Chargement des entreprises" />}>
      <TenantsLoader />
    </Suspense>
  );
}
