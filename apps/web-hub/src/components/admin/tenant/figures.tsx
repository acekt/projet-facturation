"use client";

import type { ReactNode } from "react";
import { BadgeCheck, CalendarClock, MonitorSmartphone, Users } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { KpiCell, KpiSlab } from "@workspace/ui/components/kpi-slab";
import { PopoverClose } from "@workspace/ui/components/popover";
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts";
import { capitalize } from "@workspace/ui/lib/french";
import { DEVICE_LOOK } from "@/components/admin/state-pills";
import { formatDate, formatNumber, formatPlanPrice, formatRelative } from "@/lib/format";
import type { TenantState } from "@/lib/kpi/rules";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { deadlineText, roleLabel } from "@/lib/labels";
import { countedUsers, deviceName, quotaLevel, quotaRoom, quotaUsage } from "@/lib/tenant-file";

export type SheetTab = "contract" | "users" | "fleet" | "audit";

const DEADLINE_TONE: Record<TenantState, Tone> = { active: "turquoise", trial: "royal", grace: "ambre", expired: "corail", suspended: "neutre" };
const DEVICES_SHOWN = 5;

/** Ce qu'il reste sous le quota, en couleur quand il n'y a plus de place. */
function Room({ used, max }: { used: number; max: number | null }) {
  const level = quotaLevel(used, max);
  const text = quotaRoom(used, max);
  if (level === "free") return text;
  return <strong className={level === "over" ? "font-semibold text-corail-ink" : "font-semibold text-ambre-ink"}>{text}</strong>;
}

/** Bouton d'une bulle qui ouvre l'onglet voisin. */
function TabButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <PopoverClose asChild>
      <Button variant="secondary" className="mt-3 w-full" onClick={onClick}>{children}</Button>
    </PopoverClose>
  );
}

/** Rôles présents dans l'entreprise, du plus fréquent au moins fréquent. */
function rolesOf(users: Tenant360Data["users"]): Array<[string, number]> {
  const counts = new Map<string, number>();
  for (const user of users) counts.set(roleLabel(user.role), (counts.get(roleLabel(user.role)) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "fr"));
}

export function TenantFigures({ data, now, onTab }: { data: Tenant360Data; now: number; onTab: (tab: SheetTab) => void }) {
  const { tenant, plan, users, devices } = data;
  const { licence } = tenant;
  const active = countedUsers(users).length;
  const disabled = users.filter((user) => !user.isActive).length;
  const maxUsers = plan?.maxUsers ?? null;
  const maxDevices = plan?.maxDevices ?? null;
  const last = devices[0];

  return (
    <KpiSlab aria-label="Résumé de l'entreprise">
      <KpiCell
        compact
        icon={CalendarClock}
        tone={DEADLINE_TONE[licence.state]}
        label={tenant.status === "trial" ? "Fin de l'essai" : "Échéance"}
        value={licence.deadline ? formatDate(licence.deadline) : "Aucune"}
        note={licence.deadline ? deadlineText(licence) : "L'accès n'est jamais coupé"}
      />
      <KpiCell
        compact
        icon={BadgeCheck}
        tone="violet"
        label="Formule"
        value={<span className="block truncate" title={plan?.name}>{plan?.name ?? "Aucune"}</span>}
        note={plan ? formatPlanPrice(plan.priceXaf, plan.billingPeriod) : "Aucun quota appliqué"}
      />
      <KpiCell
        compact
        icon={Users}
        tone="royal"
        label="Utilisateurs actifs"
        value={formatNumber(active)}
        unit={maxUsers === null ? undefined : `sur ${formatNumber(maxUsers)}`}
        note={<Room used={active} max={maxUsers} />}
        detail={
          users.length > 0 ? (
            <>
              <PopoverHeading title="Ses utilisateurs" hint="Le quota ne compte que les comptes actifs." />
              {rolesOf(users).map(([role, count]) => <PopoverRow key={role} label={role} value={formatNumber(count)} />)}
              <PopoverRule />
              <PopoverRow label="Désactivés" value={formatNumber(disabled)} />
              <PopoverRow strong label="Actifs" value={quotaUsage(active, maxUsers)} />
              <TabButton onClick={() => onTab("users")}>Voir les utilisateurs</TabButton>
            </>
          ) : undefined
        }
      />
      <KpiCell
        compact
        icon={MonitorSmartphone}
        tone="turquoise"
        label="Postes"
        value={formatNumber(devices.length)}
        unit={maxDevices === null ? undefined : `sur ${formatNumber(maxDevices)}`}
        align="end"
        note={
          <>
            <Room used={devices.length} max={maxDevices} />
            {last && <span className="block">{`Dernier signal ${formatRelative(last.lastSeenAt, now)}`}</span>}
          </>
        }
        detail={
          last ? (
            <>
              <PopoverHeading title="Derniers postes vus" />
              {devices.slice(0, DEVICES_SHOWN).map((device) => (
                <PopoverRow
                  key={device.deviceId}
                  dot={(DEVICE_LOOK[device.lastStatus] ?? DEVICE_LOOK.pending).tone}
                  label={deviceName(device)}
                  value={capitalize(formatRelative(device.lastSeenAt, now))}
                />
              ))}
              {devices.length > DEVICES_SHOWN && <p className="py-1.5 text-sm text-muted-foreground">{`Et ${formatNumber(devices.length - DEVICES_SHOWN)} de plus.`}</p>}
              <TabButton onClick={() => onTab("fleet")}>Voir les postes</TabButton>
            </>
          ) : undefined
        }
      />
    </KpiSlab>
  );
}
