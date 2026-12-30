"use client";

import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { Meter } from "@workspace/ui/components/meter";
import { PopoverHeading } from "@workspace/ui/components/popover-parts";
import { ofName } from "@workspace/ui/lib/french";
import { HealthPill } from "@/components/admin/state-pills";
import { formatPercent, plural } from "@/lib/format";
import type { TenantHealthDetail } from "@/lib/kpi/adoptionQueries";
import { HEALTH } from "@/lib/labels";

/** Les quatre parts du score, avec leur maximum : elles font 100. Mêmes noms dans la carte et dans la bulle. */
export const HEALTH_FACTORS = [
  { label: "Activité des postes", max: 30, key: "activityScore" },
  { label: "Factures émises", max: 25, key: "volumeScore" },
  { label: "Synchronisations", max: 25, key: "syncQualityScore" },
  { label: "Factures réglées", max: 20, key: "recoveryScore" },
] as const;

export const healthFactors = (t: Pick<TenantHealthDetail, "health">) => HEALTH_FACTORS.map((f) => ({ ...f, score: t.health[f.key] }));

/** Ce qui a donné chaque part, en clair. */
function reason(key: (typeof HEALTH_FACTORS)[number]["key"], t: TenantHealthDetail): string {
  if (key === "activityScore") return t.daysSinceLastSeen === null ? "Aucun poste relié" : t.daysSinceLastSeen === 0 ? "Un poste vu en 24 heures" : `Dernier signal il y a ${plural(t.daysSinceLastSeen, "jour")}`;
  if (key === "volumeScore") return t.invoicesLast30d === 0 ? "Aucune facture en 30 jours" : `${plural(t.invoicesLast30d, "facture")} en 30 jours`;
  if (key === "syncQualityScore") return t.syncSuccessRate === null ? "Aucune en 30 jours" : `${formatPercent(t.syncSuccessRate)} de réussite en 30 jours`;
  return t.recoveryRate === null ? "Aucune facture émise" : `${formatPercent(t.recoveryRate)} du facturé est réglé`;
}

/**
 * Score et niveau ; la bulle dit d'où viennent les points. Posé au-dessus de la ligne, qui mène à la fiche. Sur un
 * téléphone, le niveau s'écrit sous le nom de l'entreprise.
 */
export function HealthScore({ tenant }: { tenant: TenantHealthDetail }) {
  const { totalScore, category, isGracePeriod } = tenant.health;
  const { tone } = HEALTH[category];
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Score ${ofName(tenant.tenantName)} : ${totalScore} sur 100. Voir le détail`}
          className="group relative z-[1] -mx-1.5 inline-flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl px-1.5 hover:bg-card focus-visible:outline-3 focus-visible:outline-ring data-[state=open]:bg-card"
        >
          <span className="w-7 text-right text-base font-bold tabular-nums">{totalScore}</span>
          <HealthPill level={category} className="@max-[519px]/liste:hidden" />
          <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform duration-150 group-data-[state=open]:rotate-180" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[320px]" aria-label={`Détail du score ${ofName(tenant.tenantName)}`}>
        <PopoverHeading
          title={`${totalScore} sur 100`}
          hint={isGracePeriod ? "Inscrite depuis moins de 7 jours\u00a0: quelques points lui sont donnés d'avance." : "Recalculé à chaque ouverture de la page."}
        />
        <ul className="space-y-3 pt-1.5">
          {healthFactors(tenant).map((f) => (
            <li key={f.key} className="text-sm">
              <p className="flex items-baseline justify-between gap-3">
                <span className="font-semibold">{f.label}</span>
                <span className="text-muted-foreground tabular-nums"><strong className="font-bold text-foreground">{f.score}</strong>{` sur ${f.max}`}</span>
              </p>
              <Meter share={(f.score / f.max) * 100} tone={tone} className="my-1" />
              <p className="text-[13.5px] text-muted-foreground">{reason(f.key, tenant)}</p>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
