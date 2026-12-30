import {
  Ban, CalendarClock, Check, CheckCheck, CircleAlert, CircleDashed, CloudAlert, Hand, Heart, HeartCrack, HeartPulse, Hourglass, Info, Lock, Monitor, Sparkles,
  TriangleAlert, Wrench, type LucideIcon,
} from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { StatusPill } from "@workspace/ui/components/status-badge";
import type { TenantState } from "@/lib/kpi/rules";
import { ALERT_STATUS, ANNOUNCEMENT_LEVELS, DEVICE_STATUS, HEALTH, SEVERITY, TENANT_STATE } from "@/lib/labels";

/** Étiquettes d'état du Hub : un même état a le même mot, la même couleur et la même icône sur toutes les pages (ADR-0109). */

interface PillProps { className?: string }

export const TENANT_STATE_ICONS: Record<TenantState, LucideIcon> = {
  active: Check,
  trial: Hourglass,
  grace: CalendarClock,
  expired: Lock,
  suspended: Ban,
};

export function TenantStatePill({ state, className }: PillProps & { state: TenantState }) {
  const { label, tone } = TENANT_STATE[state] ?? TENANT_STATE.active;
  return <StatusPill tone={tone} icon={TENANT_STATE_ICONS[state] ?? Check} className={className}>{label}</StatusPill>;
}

const SEVERITY_ICONS: Record<string, LucideIcon> = { critical: TriangleAlert, warning: TriangleAlert, info: Info };

export function SeverityPill({ severity, className }: PillProps & { severity: string }) {
  const { label, tone } = SEVERITY[severity] ?? SEVERITY.info;
  return <StatusPill tone={tone} icon={SEVERITY_ICONS[severity] ?? Info} className={className}>{label}</StatusPill>;
}

const ALERT_ICONS: Record<string, LucideIcon> = { open: CircleDashed, acknowledged: Hand, resolved: CheckCheck };

export function AlertStatusPill({ status, className }: PillProps & { status: string }) {
  const { label, tone } = ALERT_STATUS[status] ?? ALERT_STATUS.open;
  return <StatusPill tone={tone} icon={ALERT_ICONS[status] ?? CircleDashed} className={className}>{label}</StatusPill>;
}

/** Mêmes icônes que le bandeau affiché sur les postes. */
export const LEVEL_ICONS: Record<string, LucideIcon> = { info: Info, warning: TriangleAlert, maintenance: Wrench, critical: CircleAlert };

export function LevelPill({ level, className }: PillProps & { level: string }) {
  const { label, tone } = ANNOUNCEMENT_LEVELS[level] ?? ANNOUNCEMENT_LEVELS.info;
  return <StatusPill tone={tone} icon={LEVEL_ICONS[level] ?? Info} className={className}>{label}</StatusPill>;
}

/** Pastille d'un poste dans une liste : son état se lit à la couleur et à l'icône. */
export const DEVICE_LOOK: Record<string, { icon: LucideIcon; tone: Tone }> = {
  success: { icon: Monitor, tone: DEVICE_STATUS.success.tone },
  error: { icon: CloudAlert, tone: DEVICE_STATUS.error.tone },
  pending: { icon: Monitor, tone: DEVICE_STATUS.pending.tone },
};
const DEVICE_ICONS: Record<string, LucideIcon> = { success: Check, error: CloudAlert, pending: CircleDashed };

export function DeviceStatusPill({ status, className }: PillProps & { status: string }) {
  const { label, tone } = DEVICE_STATUS[status] ?? DEVICE_STATUS.pending;
  return <StatusPill tone={tone} icon={DEVICE_ICONS[status] ?? CircleDashed} className={className}>{label}</StatusPill>;
}

export const HEALTH_ICONS: Record<keyof typeof HEALTH, LucideIcon> = { champion: Sparkles, stable: Heart, watch: HeartPulse, churn_risk: HeartCrack };

export function HealthPill({ level, className }: PillProps & { level: keyof typeof HEALTH }) {
  const { label, tone } = HEALTH[level];
  return <StatusPill tone={tone} icon={HEALTH_ICONS[level]} className={className}>{label}</StatusPill>;
}
