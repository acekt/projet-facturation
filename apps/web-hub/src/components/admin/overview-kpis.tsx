"use client";

import { BadgeCheck, Building2, MonitorSmartphone, Wallet } from "lucide-react";
import { KpiCell, SplitBar } from "@workspace/ui/components/kpi-slab";
import { Meter } from "@workspace/ui/components/meter";
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts";
import { formatFcfa, formatNumber, plural } from "@/lib/format";
import type { HubOverviewData } from "@/lib/kpi/queries";
import type { TenantState } from "@/lib/kpi/rules";
import { TENANT_STATE } from "@/lib/labels";
import { renewalSentence, type PlanShare, type Renewal } from "@/lib/overview";
import { DEVICE_LOOK } from "./state-pills";
import { PopoverChoiceLink, PopoverLink } from "./popover-link";

const STATES: readonly TenantState[] = ["active", "trial", "grace", "expired", "suspended"];

/** « 38 actives, 3 à l'essai, 1 suspendue ». */
function stateSentence(tenants: HubOverviewData["tenants"]): string {
  const parts = [
    tenants.active > 0 && plural(tenants.active, "active"),
    tenants.trial > 0 && `${formatNumber(tenants.trial)} à l'essai`,
    tenants.grace > 0 && `${formatNumber(tenants.grace)} en période de grâce`,
    tenants.expired > 0 && plural(tenants.expired, "expirée"),
    tenants.suspended > 0 && plural(tenants.suspended, "suspendue"),
  ];
  return parts.filter(Boolean).join(", ");
}

export function TenantsCell({ tenants, createdThisMonth }: { tenants: HubOverviewData["tenants"]; createdThisMonth: number }) {
  return (
    <KpiCell
      icon={Building2}
      tone="royal"
      label="Entreprises"
      value={formatNumber(tenants.total)}
      unit={tenants.total > 1 ? "inscrites" : "inscrite"}
      visual={<SplitBar parts={STATES.map((state) => ({ value: tenants[state], tone: TENANT_STATE[state].tone }))} />}
      note={stateSentence(tenants) || "Aucune pour le moment"}
      detail={
        <>
          <PopoverHeading title="Entreprises par état" hint="L'état tient compte de l'échéance de la licence." />
          {STATES.map((state) => (
            <PopoverRow key={state} dot={TENANT_STATE[state].tone} label={TENANT_STATE[state].plural} value={formatNumber(tenants[state])} />
          ))}
          <PopoverRule />
          <PopoverRow strong label="Total" value={formatNumber(tenants.total)} />
          <PopoverRow label="Inscrites ce mois-ci" value={formatNumber(createdThisMonth)} />
          <PopoverLink href="/admin/tenants">Voir les entreprises</PopoverLink>
        </>
      }
    />
  );
}

export interface SeenDevice {
  key: string;
  name: string;
  tenantId: string;
  tenantName: string;
  status: string;
  /** « il y a 3 min ». */
  seen: string;
}

export function DevicesCell({ fleet, devices }: { fleet: HubOverviewData["fleet"]; devices: SeenDevice[] }) {
  const { totalDevices, activeLast24h, stale7d } = fleet;
  return (
    <KpiCell
      icon={MonitorSmartphone}
      tone="violet"
      label="Postes vus en 24 heures"
      value={formatNumber(activeLast24h)}
      unit={`sur ${formatNumber(totalDevices)}`}
      visual={<Meter share={totalDevices > 0 ? (activeLast24h / totalDevices) * 100 : 0} tone="violet" className="my-[13px] h-2 bg-violet-soft" />}
      note={devices[0] ? `Dernier signal ${devices[0].seen}` : "Aucun poste relié"}
      detail={
        <>
          <PopoverHeading
            title="Derniers postes vus"
            hint={
              devices.length === 0
                ? "Un poste apparaît ici dès sa première synchronisation."
                : stale7d > 0
                  ? `${plural(stale7d, "poste")} sans nouvelle depuis plus de 7 jours.`
                  : "Tous ont donné signe de vie cette semaine."
            }
          />
          <div className="-mx-2">
            {devices.map((device) => {
              const { icon, tone } = DEVICE_LOOK[device.status] ?? DEVICE_LOOK.pending;
              return (
                <PopoverChoiceLink
                  key={device.key}
                  href={`/admin/tenants/${device.tenantId}?tab=fleet`}
                  icon={icon}
                  tone={tone}
                  title={<span className="block truncate">{device.name}</span>}
                  hint={<span className="block truncate">{`${device.tenantName}, ${device.seen}`}</span>}
                />
              );
            })}
          </div>
          <PopoverLink href="/admin/sync">Voir tous les postes</PopoverLink>
        </>
      }
    />
  );
}

/** Ce qui se termine dans la semaine passe avant le reste du mois. */
const SOON_DAYS = 7;
const RENEWALS_SHOWN = 5;

export function RenewalsCell({ renewals }: { renewals: Renewal[] }) {
  const late = renewals.filter((r) => r.daysLeft < 0).length;
  const soon = renewals.filter((r) => r.daysLeft >= 0 && r.daysLeft <= SOON_DAYS).length;
  return (
    <KpiCell
      icon={BadgeCheck}
      tone="ambre"
      label="Licences à prolonger"
      value={formatNumber(renewals.length)}
      unit="sous 30 jours"
      visual={
        <SplitBar
          parts={[
            { value: late, tone: "corail" },
            { value: soon, tone: "ambre" },
            { value: renewals.length - late - soon, tone: "royal" },
          ]}
        />
      }
      note={renewalSentence(renewals)}
      detail={
        <>
          <PopoverHeading title="Échéances à préparer" hint="Licences et essais échus, ou à échéance dans les 30 jours." />
          <PopoverRow dot="corail" label="Échéance passée" value={formatNumber(late)} />
          <PopoverRow dot="ambre" label="Dans les 7 jours" value={formatNumber(soon)} />
          <PopoverRow dot="royal" label="Plus tard dans le mois" value={formatNumber(renewals.length - late - soon)} />
          {renewals.length > 0 && <PopoverRule />}
          {renewals.slice(0, RENEWALS_SHOWN).map((r) => (
            <PopoverRow key={r.id} label={r.name} value={r.text} />
          ))}
          <PopoverLink href="/admin/licences">{renewals.length > RENEWALS_SHOWN ? `Voir les ${formatNumber(renewals.length)} échéances` : "Ouvrir les licences"}</PopoverLink>
        </>
      }
    />
  );
}

export function SubscriptionsCell({ mrrXaf, clients, plans }: { mrrXaf: number; clients: number; plans: PlanShare[] }) {
  const paid = plans.filter((plan) => plan.monthlyXaf > 0);
  return (
    <KpiCell
      icon={Wallet}
      tone="turquoise"
      label="Abonnements par mois"
      value={formatNumber(mrrXaf)}
      unit="FCFA"
      align="end"
      visual={<SplitBar parts={paid.map((plan) => ({ value: plan.monthlyXaf, tone: plan.tone }))} />}
      note={clients === 0 ? "Aucune entreprise cliente" : plural(clients, "entreprise cliente", "entreprises clientes")}
      detail={
        <>
          <PopoverHeading title="Ce que rapportent les formules" hint="Entreprises clientes seulement. Une formule annuelle compte pour un douzième." />
          {paid.map((plan) => (
            <PopoverRow key={plan.id} dot={plan.tone} label={plan.name} value={formatNumber(plan.monthlyXaf)} />
          ))}
          {paid.length === 0 && <p className="py-1.5 text-muted-foreground">Aucune entreprise ne paie d&apos;abonnement pour le moment.</p>}
          <PopoverRule />
          <PopoverRow strong label="Total par mois" value={formatFcfa(mrrXaf)} />
          <PopoverLink href="/admin/licences">Ouvrir les formules</PopoverLink>
        </>
      }
    />
  );
}
