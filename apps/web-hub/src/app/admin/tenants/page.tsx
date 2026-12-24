import { Suspense } from "react";
import { getTenantsList } from "@/lib/kpi/tenant360";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";
import { TenantsTable } from "@/components/admin/tenants-table";
import { Building2 } from "lucide-react";

export const instant = false;

async function TenantsLoader() {
  const [tenants, catalog] = await Promise.all([getTenantsList(), getPlansAndLicences()]);
  // Audit 24/12 (H5) : le formulaire de création ne proposait qu'un faux « Starter » ; il liste les plans actifs.
  const plans = catalog.plans.filter((p) => p.isActive).map((p) => ({ id: p.id, name: p.name }));
  return <TenantsTable initialTenants={tenants} plans={plans} />;
}

function TenantsSkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="h-14 rounded-xl bg-card border border-border" />
      <div className="h-96 rounded-2xl bg-card border border-border" />
    </div>
  );
}

export default function AdminTenantsPage() {
  return (
    <div className="space-y-6">
      {/* En-tête harmonisé - Rendu immédiat à 0 ms */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 p-6 rounded-2xl bg-card border border-border shadow-xs">
        <div className="space-y-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5">
              <Building2 className="h-6 w-6 text-primary" />
              Entreprises Clientes (Tenants)
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-primary/10 text-primary border border-primary/20 font-mono">
              Multi-Tenant RLS
            </span>
          </div>
          <p className="text-sm text-muted-foreground">
            Gestion du cycle de vie des organisations SaaS, contrôle des abonnements et suspension administrative.
          </p>
        </div>
      </div>

      {/* Streaming Suspense non-bloquant */}
      <Suspense fallback={<TenantsSkeleton />}>
        <TenantsLoader />
      </Suspense>
    </div>
  );
}
