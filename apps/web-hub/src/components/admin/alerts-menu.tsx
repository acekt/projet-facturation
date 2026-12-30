"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Bell, BellOff, RefreshCw } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { ChoiceContent, choiceClassName } from "@workspace/ui/components/popover-parts";
import { cn } from "@workspace/ui/lib/utils";
import { alertLook } from "@/lib/alert-look";
import { formatNumber, formatRelative, plural } from "@/lib/format";
import type { AlertItem } from "@/lib/kpi/alerts";

/** Alertes que personne n'a prises en charge : leur nombre, et les plus graves. */
export interface OpenAlerts {
  total: number;
  first: AlertItem[];
}

export const ALERTS_HREF = "/admin/announcements?tab=alerts";

/** Pastille rouge d'un compte d'alertes, dans la cloche et la barre du téléphone. */
export function AlertCount({ count, className }: { count: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute min-w-5 rounded-full bg-[#d5343a] px-[5px] py-[3px] text-center text-[11.5px] leading-[1.2] font-bold text-white tabular-nums ring-2",
        className,
      )}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

/** Cloche : les alertes ouvertes les plus graves, et l'accès à la page complète. */
export function AlertsMenu({ alerts, triggerVariant }: { alerts: OpenAlerts | null; triggerVariant: "glass" | "outline" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reading, startReading] = useTransition();
  const total = alerts?.total ?? 0;
  const label = alerts === null ? "Alertes, lecture impossible" : total > 0 ? `Alertes (${plural(total, "ouverte")})` : "Alertes";

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant={triggerVariant} size="icon" aria-label={label} className="relative max-md:hidden">
          {alerts === null ? <BellOff className="size-[19px]" aria-hidden="true" /> : <Bell className="size-[19px]" aria-hidden="true" />}
          {total > 0 && <AlertCount count={total} className={cn("-top-[5px] -right-[5px]", triggerVariant === "glass" ? "ring-[rgba(10,26,72,.9)]" : "ring-background")} />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Alertes ouvertes" className="flex w-[396px] flex-col overflow-hidden p-0">
        <p className="shrink-0 px-[18px] pt-4 pb-2 text-base font-bold tracking-[-0.01em]">
          Alertes ouvertes
          {total > 0 && <span className="ml-2 text-sm font-medium tracking-normal text-muted-foreground">{formatNumber(total)}</span>}
        </p>
        {alerts === null ? (
          <div className="px-[18px] pb-5 text-sm">
            <p className="text-pretty text-muted-foreground">Les alertes n&apos;ont pas pu être lues. Les autres pages restent utilisables.</p>
            <Button variant="soft" size="sm" className="mt-3" disabled={reading} onClick={() => startReading(() => router.refresh())}>
              <RefreshCw className={cn(reading && "animate-spin")} aria-hidden="true" />
              Réessayer
            </Button>
          </div>
        ) : total === 0 ? (
          <EmptyState
            icon={Bell}
            className="px-6 pt-1 pb-7"
            illustration="bouclier"
            title="Rien à signaler"
            description="Une erreur de synchronisation, un poste silencieux ou une licence à renouveler s'affichera ici."
          />
        ) : (
          <>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-2 pb-2">
              {alerts.first.map((alert) => {
                const { icon, tone } = alertLook(alert);
                return (
                  <Link
                    key={alert.id}
                    href={alert.tenantId ? `/admin/tenants/${alert.tenantId}` : ALERTS_HREF}
                    prefetch={false}
                    onClick={() => setOpen(false)}
                    className={choiceClassName}
                  >
                    <ChoiceContent
                      icon={icon}
                      tone={tone}
                      title={<span className="block truncate">{alert.tenantName || alert.title}</span>}
                      hint={alert.message.replace(/\.$/, "")}
                      end={<span className="shrink-0 self-start pt-1 text-xs whitespace-nowrap text-muted-foreground">{formatRelative(alert.createdAt)}</span>}
                    />
                  </Link>
                );
              })}
            </div>
            <div className="shrink-0 border-t border-border p-2">
              <Button asChild variant="soft" className="w-full">
                <Link href={ALERTS_HREF} onClick={() => setOpen(false)}>
                  {total > alerts.first.length ? `Voir les ${formatNumber(total)} alertes` : "Toutes les alertes"}
                </Link>
              </Button>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}
