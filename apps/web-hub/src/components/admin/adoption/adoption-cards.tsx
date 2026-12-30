import { Meter } from "@workspace/ui/components/meter";
import { DetailsRows } from "@workspace/ui/components/details";
import { SectionCard } from "@workspace/ui/components/section-card";
import { HEALTH_FACTORS } from "@/components/admin/adoption/health-score";
import { formatNumber, formatPercent, plural } from "@/lib/format";
import type { FeatureAdoptionMetric } from "@/lib/kpi/adoptionQueries";

/** Score moyen, et ce qui compte dans le score d'une entreprise. */
export function ScoreCard({ average, tenants }: { average: number; tenants: number }) {
  return (
    <SectionCard title="Score de santé">
      <p className="text-[1.6875rem] leading-tight font-bold tracking-[-0.03em] whitespace-nowrap proportional-nums">
        {tenants > 0 ? formatNumber(average) : "Aucune donnée"}
        {tenants > 0 && <span className="ml-[.28em] text-[14.5px] font-medium tracking-normal text-muted-foreground">{"sur 100 en moyenne"}</span>}
      </p>
      <p className="pt-1 pb-1 text-sm text-pretty text-muted-foreground">Il repère les entreprises qui ont besoin d&apos;aide avant qu&apos;elles n&apos;arrêtent d&apos;utiliser Facturier.</p>
      <DetailsRows rows={HEALTH_FACTORS.map((f) => [f.label, plural(f.max, "point")] as const)} />
    </SectionCard>
  );
}

/** Part des entreprises qui se servent de chaque fonction. */
export function FeaturesCard({ features }: { features: FeatureAdoptionMetric[] }) {
  return (
    <SectionCard title="Fonctions utilisées">
      <ul className="space-y-4 pt-1">
        {features.map((f) => (
          <li key={f.featureKey} className="text-sm">
            <p className="flex items-baseline justify-between gap-3">
              <span className="min-w-0 font-semibold">{f.label}</span>
              <span className="shrink-0 font-bold tabular-nums">{formatPercent(f.percentage)}</span>
            </p>
            <Meter share={f.percentage} tone="violet" className="my-1.5 h-2" />
            <p className="text-[13.5px] text-muted-foreground tabular-nums">{`${plural(f.adoptedCount, "entreprise")} sur ${formatNumber(f.totalCount)}`}</p>
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}
