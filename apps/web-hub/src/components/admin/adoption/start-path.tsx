"use client";

import { Building2, HandCoins, MonitorSmartphone, ReceiptText, type LucideIcon } from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { KpiCell, KpiSlab } from "@workspace/ui/components/kpi-slab";
import { Meter } from "@workspace/ui/components/meter";
import { PopoverHeading, PopoverRow } from "@workspace/ui/components/popover-parts";
import { cn } from "@workspace/ui/lib/utils";
import { formatNumber, formatPercent } from "@/lib/format";
import type { FunnelStep } from "@/lib/kpi/adoptionQueries";

const LOOK: ReadonlyArray<{ icon: LucideIcon; tone: Tone; track: string }> = [
  { icon: Building2, tone: "royal", track: "bg-royal-soft" },
  { icon: MonitorSmartphone, tone: "violet", track: "bg-violet-soft" },
  { icon: ReceiptText, tone: "ambre", track: "bg-ambre-soft" },
  { icon: HandCoins, tone: "turquoise", track: "bg-turquoise-soft" },
];

/** De l'inscription au premier règlement encaissé : combien d'entreprises ont franchi chaque étape. */
export function StartPath({ steps }: { steps: FunnelStep[] }) {
  return (
    <KpiSlab flat aria-label="Parcours de démarrage">
      {steps.map((step, index) => {
        const { icon, tone, track } = LOOK[index] ?? LOOK[0];
        const before = steps[index - 1];
        const stopped = before ? before.count - step.count : 0;
        return (
          <KpiCell
            key={step.id}
            icon={icon}
            tone={tone}
            label={step.label}
            value={formatNumber(step.count)}
            unit={index === 0 ? undefined : `sur ${formatNumber(steps[0].count)}`}
            align={index === steps.length - 1 ? "end" : "start"}
            visual={<Meter share={step.overallRate} tone={tone} className={cn("my-[13px] h-2", track)} />}
            note={index === 0 ? "Point de départ" : before.count === 0 ? "Aucune entreprise" : `${formatPercent(step.conversionRate)} de l'étape précédente`}
            detail={
              <>
                <PopoverHeading title={step.label.replace(/^\d+\.\s*/, "")} hint={`${step.description}.`} />
                <PopoverRow label="Entreprises" value={formatNumber(step.count)} />
                <PopoverRow label="Part des entreprises inscrites" value={formatPercent(step.overallRate)} />
                {before && <PopoverRow label="Arrêtées à l'étape précédente" value={stopped > 0 ? formatNumber(stopped) : "Aucune"} />}
              </>
            }
          />
        );
      })}
    </KpiSlab>
  );
}
