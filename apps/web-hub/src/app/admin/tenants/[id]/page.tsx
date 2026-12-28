import Link from "next/link";
import { notFound } from "next/navigation";
import { getTenant360 } from "@/lib/kpi/tenant360";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";
import { Tenant360View } from "@/components/admin/tenant-360-view";
import { ArrowLeft, Building2 } from "lucide-react";
import { Button } from "@workspace/ui/components/button";

export const instant = false;

export default async function TenantDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [data, catalogue] = await Promise.all([getTenant360(id), getPlansAndLicences()]);

  if (!data) {
    return (
      <div className="min-h-[50vh] flex flex-col items-center justify-center text-center p-6 space-y-4">
        <div className="h-14 w-14 rounded-2xl bg-card border border-border flex items-center justify-center text-muted-foreground shadow-xs">
          <Building2 className="h-7 w-7 text-primary" />
        </div>
        <div className="space-y-1">
          <h2 className="text-xl font-bold text-foreground">Entreprise non trouvée</h2>
          <p className="text-xs text-muted-foreground">
            Le tenant identifié par <code className="font-mono text-primary">{id}</code> n&apos;existe pas ou a été supprimé.
          </p>
        </div>
        <Button asChild variant="outline" size="sm" className="text-xs border-border bg-secondary/50 hover:bg-secondary text-foreground cursor-pointer">
          <Link href="/admin/tenants">
            <ArrowLeft className="mr-1.5 h-3.5 w-3.5" />
            Retour aux tenants
          </Link>
        </Button>
      </div>
    );
  }

  // Audit 27/12 : plans actifs proposés au changement de formule depuis la vue 360.
  const plans = catalogue.plans
    .filter((p) => p.isActive)
    .map((p) => ({ id: p.id, name: p.name, priceXaf: p.priceXaf, billingPeriod: p.billingPeriod }));

  return <Tenant360View data={data} plans={plans} />;
}
