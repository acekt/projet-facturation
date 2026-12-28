import type { ReactNode } from "react";
import { Badge } from "@workspace/ui/components/badge";
import { cn } from "@workspace/ui/lib/utils";
import { TENANT_STATE, TONE_CLASSES, type Tone } from "@/lib/labels";
import type { TenantState } from "@/lib/kpi/rules";

/** Badge de statut unique du Hub : même taille et mêmes couleurs partout, lisibles en clair et en sombre. */
export function ToneBadge({ tone, className, children }: { tone: Tone; className?: string; children: ReactNode }) {
  return (
    <Badge variant="outline" className={cn("text-[11px] font-medium", TONE_CLASSES[tone], className)}>
      {children}
    </Badge>
  );
}

export function TenantStateBadge({ state, className }: { state: TenantState; className?: string }) {
  const { label, tone } = TENANT_STATE[state] ?? TENANT_STATE.active;
  return <ToneBadge tone={tone} className={className}>{label}</ToneBadge>;
}
