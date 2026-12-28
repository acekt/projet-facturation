import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTenant360 } from "@/lib/kpi/tenant360";
import { getPlansAndLicences } from "@/lib/kpi/licenceActions";
import { getActiveBreakGlassGrants } from "@/lib/breakGlass";
import { Tenant360View } from "@/components/admin/tenant-360-view";

export const instant = false;

/** Le nom de l'entreprise dans l'onglet du navigateur (lecture mise en commun avec la page). */
export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const data = await getTenant360((await params).id);
  return { title: data?.tenant.name ?? "Entreprise introuvable" };
}

export default async function TenantDetailsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [data, catalogue, grants] = await Promise.all([getTenant360(id), getPlansAndLicences(), getActiveBreakGlassGrants(id)]);

  if (!data) notFound();

  // Audit 27/12 : formules actives proposées au changement de formule depuis la fiche entreprise.
  const plans = catalogue.plans
    .filter((p) => p.isActive)
    .map((p) => ({ id: p.id, name: p.name, priceXaf: p.priceXaf, billingPeriod: p.billingPeriod, maxUsers: p.maxUsers, maxDevices: p.maxDevices }));

  const activeBreakGlass = grants[0] ? { id: grants[0].id, expiresAt: grants[0].expiresAt } : null;

  return <Tenant360View data={data} plans={plans} activeBreakGlass={activeBreakGlass} />;
}
