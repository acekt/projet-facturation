import { MonitorSmartphone, Users, type LucideIcon } from "lucide-react";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { cn } from "@workspace/ui/lib/utils";
import { formatFcfa, formatPlanPrice, plural } from "@/lib/format";
import type { PlanDetail } from "@/lib/kpi/licenceActions";

/** « 10 utilisateurs », « Postes sans limite ». */
const quota = (max: number | null, one: string, many: string) => (max === null ? `${many.charAt(0).toUpperCase()}${many.slice(1)} sans limite` : plural(max, one, many));

function Quota({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <li className="flex items-center gap-2.5">
      <Icon aria-hidden="true" className="size-4.5 shrink-0 text-primary" />
      {children}
    </li>
  );
}

/** Cinq, six ou neuf formules : trois par rangée, sinon la dernière rangée reste à moitié vide. */
const threeByThree = (count: number) => count === 5 || count === 6 || count === 9;

/**
 * Catalogue : ce que chaque formule coûte, autorise et rapporte. Les cartes d'une même rangée partagent leurs lignes :
 * prix et quotas restent alignés, qu'une formule ait une description ou non.
 */
export function PlanCards({ plans }: { plans: PlanDetail[] }) {
  return (
    <ul className={cn("-mb-4 grid gap-x-4", threeByThree(plans.length) ? "grid-cols-[repeat(auto-fit,minmax(min(100%,--spacing(80)),1fr))]" : "grid-cols-[repeat(auto-fit,minmax(min(100%,--spacing(62)),1fr))]")}>
      {plans.map((plan) => (
        <li key={plan.id} className="panel row-span-4 mb-4 grid min-w-0 grid-rows-subgrid px-6 pt-5 pb-5">
          <div className="min-w-0">
            <div className="flex items-start justify-between gap-3">
              <h3 className="title-card min-w-0 break-words">{plan.name}</h3>
              {!plan.isActive && <StatusPill tone="neutre">Retirée</StatusPill>}
            </div>
            {plan.description && <p className="pt-0.5 text-sm text-pretty text-muted-foreground">{plan.description}</p>}
          </div>
          <p className="pt-3 text-2xl leading-tight font-bold tracking-[-0.03em] proportional-nums">{formatPlanPrice(plan.priceXaf, plan.billingPeriod)}</p>
          <ul className="space-y-2 pt-3.5 pb-4 text-sm font-medium">
            <Quota icon={Users}>{quota(plan.maxUsers, "utilisateur", "utilisateurs")}</Quota>
            <Quota icon={MonitorSmartphone}>{quota(plan.maxDevices, "poste", "postes")}</Quota>
          </ul>
          <div className="border-t border-border pt-3.5 text-sm tabular-nums">
            <p className="font-semibold">{plan.subscribersCount === 0 ? "Aucune entreprise en service" : plural(plan.subscribersCount, "entreprise en service", "entreprises en service")}</p>
            <p className="text-xs text-muted-foreground">{plan.monthlyRevenueXaf > 0 ? `${formatFcfa(plan.monthlyRevenueXaf)} par mois` : "Aucun revenu mensuel"}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
