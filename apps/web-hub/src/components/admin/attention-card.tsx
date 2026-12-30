"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, ChevronRight, CircleCheck, CloudAlert, Gauge, Hourglass, Lock, MonitorOff, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { IconBubble, InitialsAvatar, type Tone } from "@workspace/ui/components/icon-tile";
import { CardEmpty, CardLink, SectionCard, cardLinkClassName } from "@workspace/ui/components/section-card";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { ofName } from "@workspace/ui/lib/french";
import { cn } from "@workspace/ui/lib/utils";
import type { AttentionItem, AttentionKind } from "@/lib/attention";
import { plural } from "@/lib/format";
import { ALERTS_HREF } from "./alerts-menu";
import { ExtendLicenceDialog, type LicenceToExtend } from "./extend-licence-dialog";

const SHOWN = 6;

const LOOK: Record<AttentionKind, { icon: LucideIcon; tone: Tone }> = {
  blocked: { icon: Lock, tone: "corail" },
  grace: { icon: CalendarClock, tone: "ambre" },
  errors: { icon: CloudAlert, tone: "corail" },
  renewal: { icon: CalendarClock, tone: "ambre" },
  trial: { icon: Hourglass, tone: "violet" },
  silent: { icon: MonitorOff, tone: "ambre" },
  other: { icon: TriangleAlert, tone: "ambre" },
  quota: { icon: Gauge, tone: "violet" },
};

/** Le geste qui règle le point : `null`, la prolongation s'ouvre sur place. */
const ACTIONS: Record<AttentionKind, { label: string; purpose: string; query: string } | null> = {
  blocked: null,
  grace: null,
  renewal: null,
  trial: { label: "Proposer", purpose: "Proposer une formule à", query: "?action=plan" },
  quota: { label: "Agrandir", purpose: "Choisir une formule plus grande pour", query: "?action=plan" },
  errors: { label: "Voir les postes", purpose: "Voir les postes de", query: "?tab=fleet" },
  silent: { label: "Voir les postes", purpose: "Voir les postes de", query: "?tab=fleet" },
  other: { label: "Ouvrir", purpose: "Ouvrir la fiche de", query: "" },
};

function ActionButton({ item, onExtend }: { item: AttentionItem; onExtend: () => void }) {
  const action = ACTIONS[item.kind];
  if (!action) {
    return <Button variant="soft" aria-label={`Prolonger la licence ${ofName(item.name)}`} onClick={onExtend}>Prolonger</Button>;
  }
  return (
    <Button asChild variant="soft">
      <Link href={`/admin/tenants/${item.tenantId}${action.query}`} aria-label={`${action.purpose} ${item.name}`}>{action.label}</Link>
    </Button>
  );
}

/**
 * Ce qui demande une décision, une ligne par entreprise. Sur un téléphone, la ligne entière mène à la fiche, où se trouvent
 * les mêmes gestes.
 */
export function AttentionCard({ items }: { items: AttentionItem[] }) {
  const [showAll, setShowAll] = useState(false);
  const [extended, setExtended] = useState<LicenceToExtend | null>(null);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  const shown = showAll ? items : items.slice(0, SHOWN);
  const hidden = items.length - shown.length;
  const cell = "border-t border-border py-2.5";
  const wideOnly = "hidden @min-[560px]/traiter:table-cell";

  return (
    <SectionCard
      className="@container/traiter pb-2.5"
      title="À traiter aujourd'hui"
      action={<Link href={ALERTS_HREF} className={cardLinkClassName}>Toutes les alertes</Link>}
    >
      {items.length === 0 ? (
        <div className="pb-2.5">
          <CardEmpty icon={<IconBubble icon={CircleCheck} tone="turquoise" />}>
            Rien à traiter. Une licence à prolonger, un poste silencieux ou un quota atteint apparaîtra ici, le plus urgent d&apos;abord.
          </CardEmpty>
        </div>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs whitespace-nowrap text-muted-foreground @max-[559px]/traiter:sr-only">
            <tr>
              <th scope="col" className="pb-2.5 font-medium">Entreprise</th>
              <th scope="col" className={cn(wideOnly, "pb-2.5 pl-6 font-medium")}>État</th>
              <th scope="col" className="w-px pb-2.5 pl-5"><span className="sr-only">Action</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((item) => {
              const { icon, tone } = LOOK[item.kind];
              const others = item.others.length;
              return (
                <tr key={item.tenantId} className="relative">
                  <th scope="row" className={cn(cell, "w-full max-w-0 font-normal")}>
                    <span className="flex items-center gap-3">
                      <IconBubble icon={icon} tone={tone} className="size-[42px] [&_svg]:size-5 @min-[560px]/traiter:hidden" />
                      <InitialsAvatar name={item.name} className="size-10 @max-[559px]/traiter:hidden" />
                      <span className="min-w-0 flex-1">
                        <Link
                          href={`/admin/tenants/${item.tenantId}`}
                          title={item.name}
                          className="block max-w-full truncate rounded-sm text-[15px] font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring @max-[559px]/traiter:after:absolute @max-[559px]/traiter:after:inset-0"
                        >
                          {item.name}
                        </Link>
                        <span
                          className="block truncate text-muted-foreground tabular-nums @max-[559px]/traiter:line-clamp-2 @max-[559px]/traiter:whitespace-normal"
                          title={[item.reason, ...item.others].join("\n")}
                        >
                          {item.reason}
                          {others > 0 && `, et ${plural(others, "autre point", "autres points")}`}
                        </span>
                      </span>
                    </span>
                  </th>
                  <td className={cn(cell, wideOnly, "pl-6")}>
                    <StatusPill tone={tone} icon={icon}>{item.status}</StatusPill>
                  </td>
                  <td className={cn(cell, "pl-3 text-right @min-[560px]/traiter:pl-6")}>
                    <span className="@max-[559px]/traiter:hidden">
                      <ActionButton
                        item={item}
                        onExtend={() => {
                          setExtended({ id: item.tenantId, name: item.name, state: item.licence.state, deadline: item.licence.deadline });
                          setIsExtendOpen(true);
                        }}
                      />
                    </span>
                    <ChevronRight aria-hidden="true" className="size-[19px] text-muted-foreground @min-[560px]/traiter:hidden" />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {(hidden > 0 || (showAll && items.length > SHOWN)) && (
        <div className="border-t border-border pt-2 pb-0.5 text-center">
          <CardLink aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
            {showAll ? "Réduire la liste" : `Afficher ${hidden === 1 ? "l'autre" : `les ${hidden} autres`}`}
          </CardLink>
        </div>
      )}
      <ExtendLicenceDialog tenant={extended} open={isExtendOpen} onOpenChange={setIsExtendOpen} />
    </SectionCard>
  );
}
