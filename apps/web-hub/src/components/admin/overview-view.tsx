"use client";

import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiSlab } from "@workspace/ui/components/kpi-slab";
import { HeroLightPicker, PhotoPage, useHeroLight } from "@workspace/ui/components/photo-hero";
import { attentionSentence, type Attention } from "@/lib/attention";
import { formatFcfa, plural } from "@/lib/format";
import type { HubOverviewData } from "@/lib/kpi/queries";
import type { PlanShare, Renewal } from "@/lib/overview";
import { AttentionCard } from "./attention-card";
import { RefreshButton } from "./list-controls";
import { MoneyChart, type MoneyDay } from "./money-chart";
import { PlansCard, SyncWeekCard, type SyncDay } from "./overview-cards";
import { DevicesCell, RenewalsCell, SubscriptionsCell, TenantsCell, type SeenDevice } from "./overview-kpis";

export interface OverviewViewProps {
  /** Prénom du super-administrateur ; vide, la phrase s'adresse à l'équipe. */
  firstName: string;
  attention: Attention;
  overview: HubOverviewData;
  devices: SeenDevice[];
  renewals: Renewal[];
  plans: PlanShare[];
  /** Entreprises qui paient un abonnement. */
  clients: number;
  moneyDays: MoneyDay[];
  syncDays: SyncDay[];
}

function Hero({ firstName, attention }: Pick<OverviewViewProps, "firstName" | "attention">) {
  const { greeting } = useHeroLight();
  const { lead, main, rest } = attentionSentence(attention);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-5 @max-[719px]/hero:grid-cols-[auto_minmax(0,1fr)] @max-[719px]/hero:gap-x-2.5">
      <div className="col-span-2 min-w-0">
        <h1 className="text-[clamp(1.875rem,7cqi,2.625rem)] leading-[1.08] font-bold tracking-[-0.032em]">
          {`${greeting}, ${firstName || "équipe Facturier"}`}
        </h1>
        <p className="max-w-[25em] pt-2.5 text-[19px] leading-[1.42] text-pretty text-[#dfe8ff]">
          {lead && <><strong className="font-bold text-white">{lead}</strong> </>}
          {main}
          {rest && <><br />{rest}</>}
        </p>
      </div>
      <div className="flex flex-wrap gap-2.5 pt-5">
        <Button asChild variant="white">
          <Link href="/admin/tenants?new=1">
            <Plus aria-hidden="true" />
            Ajouter une entreprise
          </Link>
        </Button>
        {/* Dans une page étroite : l'essentiel sur une ligne. Les entreprises sont dans la barre du bas, la photo suit l'heure. */}
        <Button asChild variant="glass" className="@max-[719px]/hero:hidden">
          <Link href="/admin/tenants">Voir les entreprises</Link>
        </Button>
      </div>
      <div className="flex items-center gap-2.5 pt-5">
        <RefreshButton variant="glass" />
        <HeroLightPicker className="@max-[719px]/hero:hidden" />
      </div>
    </div>
  );
}

/** Centre de contrôle : ce qui demande une décision d'abord, l'état du parc ensuite. */
export function OverviewView({ firstName, attention, overview, devices, renewals, plans, clients, moneyDays, syncDays }: OverviewViewProps) {
  const { documentsCreated, revenueXaf } = overview.todayMetrics;
  return (
    <PhotoPage
      hero={<Hero firstName={firstName} attention={attention} />}
      slab={
        <KpiSlab aria-label="Chiffres clés">
          <TenantsCell tenants={overview.tenants} createdThisMonth={overview.tenantsCreatedThisMonth} />
          <DevicesCell fleet={overview.fleet} devices={devices} />
          <RenewalsCell renewals={renewals} />
          <SubscriptionsCell mrrXaf={overview.mrrEstimateXaf} clients={clients} plans={plans} />
        </KpiSlab>
      }
    >
      <div className="flex flex-wrap items-start gap-6 pt-6">
        <div className="flex min-w-0 flex-[999_1_540px] flex-col gap-6">
          <AttentionCard items={attention.items} />
          <MoneyChart
            days={moneyDays}
            note={
              documentsCreated === 0
                ? "Aucun document émis aujourd'hui pour le moment."
                : `Aujourd'hui\u00a0: ${plural(documentsCreated, "document émis", "documents émis")}, ${formatFcfa(revenueXaf)} facturés.`
            }
          />
        </div>
        <div className="flex min-w-0 flex-[1_1_336px] flex-col gap-6">
          <SyncWeekCard days={syncDays} />
          <PlansCard plans={plans} />
        </div>
      </div>
    </PhotoPage>
  );
}
