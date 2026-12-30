"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarClock, CircleMinus, Megaphone, Radio, type LucideIcon } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { ListPanel, usePagedRows } from "@/components/admin/list-controls";
import { LEVEL_ICONS } from "@/components/admin/state-pills";
import { useToast } from "@/components/admin/toast-context";
import { formatDate } from "@/lib/format";
import { toggleAnnouncementAction, type AnnouncementItem, type AnnouncementState } from "@/lib/kpi/announcementActions";
import { ANNOUNCEMENT_LEVELS } from "@/lib/labels";

const STATES: Record<AnnouncementState, { label: string; plural: string; tone: Tone; icon: LucideIcon }> = {
  live: { label: "En ligne", plural: "En ligne", tone: "turquoise", icon: Radio },
  scheduled: { label: "Programmée", plural: "Programmées", tone: "royal", icon: CalendarClock },
  paused: { label: "Retirée", plural: "Retirées", tone: "ambre", icon: CircleMinus },
  ended: { label: "Terminée", plural: "Terminées", tone: "neutre", icon: CalendarCheck },
};
type Filter = "all" | AnnouncementState;

export function AnnouncementList({ announcements, onCreate }: { announcements: AnnouncementItem[]; onCreate: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [filter, setFilter] = useState<Filter>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const rows = announcements.filter((a) => filter === "all" || a.state === filter);
  const { pageRows, pager } = usePagedRows(rows, filter, ["annonce", "annonces"]);
  const count = (state: AnnouncementState) => announcements.filter((a) => a.state === state).length;

  const toggle = async (a: AnnouncementItem) => {
    setBusyId(a.id);
    try {
      const res = await toggleAnnouncementAction(a.id, !a.isActive);
      if (res.success) {
        toast.success(
          a.isActive ? "Annonce retirée" : "Annonce remise en ligne",
          a.isActive ? "Elle disparaît des postes à leur prochaine synchronisation." : "Elle s'affiche sur les postes à leur prochaine synchronisation.",
        );
        router.refresh();
      } else {
        toast.error("L'annonce n'a pas été modifiée", res.error);
      }
    } catch {
      toast.error("L'annonce n'a pas été modifiée", "La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.");
    } finally {
      setBusyId(null);
    }
  };

  if (announcements.length === 0) {
    return (
      <ListPanel label="Liste des annonces">
        <EmptyState
          icon={Megaphone}
          illustration="cloche"
          title="Aucune annonce"
          description="Une annonce s'affiche en haut de l'application des entreprises choisies : une maintenance, une nouveauté, une consigne."
          actionLabel="Diffuser une annonce"
          actionVariant="default"
          onAction={onCreate}
        />
      </ListPanel>
    );
  }
  return (
    <div className="space-y-5">
      <FilterCards
        longLabels
        label="État des annonces"
        value={filter}
        onValueChange={(value) => setFilter(value as Filter)}
        options={[
          { value: "all", label: "Toutes", count: announcements.length, icon: Megaphone, tone: "nuit" },
          ...(["live", "scheduled", "paused", "ended"] as const)
            // Le Hub ne programme pas d'annonce : cette carte n'existe que si la base en contient une.
            .filter((state) => state !== "scheduled" || count(state) > 0)
            .map((state) => ({ value: state, label: STATES[state].plural, count: count(state), icon: STATES[state].icon, tone: STATES[state].tone })),
        ]}
      />
      <ListPanel label="Liste des annonces" pager={rows.length > 0 && pager} className="pt-1.5">
        {rows.length === 0 ? (
          <EmptyState icon={Megaphone} title="Aucune annonce dans cet état" description="Choisissez un autre état pour retrouver vos annonces." actionLabel="Tout afficher" onAction={() => setFilter("all")} />
        ) : (
          <ul className="px-2.5 pb-2">
            {pageRows.map((a) => {
              const level = ANNOUNCEMENT_LEVELS[a.level] ?? ANNOUNCEMENT_LEVELS.info;
              const state = STATES[a.state];
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-3.5 py-4 first:border-t-0">
                  <div className="flex min-w-0 flex-[1_1_360px] items-start gap-3.5">
                    <IconBubble icon={LEVEL_ICONS[a.level] ?? LEVEL_ICONS.info} tone={level.tone} className="size-[42px] [&_svg]:size-5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <h2 className="min-w-0 text-[15px] leading-snug font-semibold break-words">{a.title}</h2>
                        <StatusPill tone={state.tone} icon={state.icon}>{state.label}</StatusPill>
                      </div>
                      <p className="max-w-[72ch] pt-1 text-sm break-words whitespace-pre-line text-foreground">{a.body}</p>
                      <p className="pt-1 text-[13.5px] text-muted-foreground tabular-nums">
                        {a.targetTenantId && a.targetTenantName ? (
                          <>
                            Pour{" "}
                            <Link href={`/admin/tenants/${a.targetTenantId}`} prefetch={false} className="rounded-sm font-medium text-foreground hover:text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring">
                              {a.targetTenantName}
                            </Link>
                          </>
                        ) : (
                          "Pour toutes les entreprises"
                        )}
                        {`, niveau «\u00a0${level.label.toLowerCase()}\u00a0», depuis le ${formatDate(a.startsAt)}${a.endsAt ? ` et jusqu'au ${formatDate(a.endsAt)} inclus` : ", sans date de fin"}.`}
                      </p>
                    </div>
                  </div>
                  {a.state !== "ended" && (
                    <Button
                      variant={a.isActive ? "outline" : "soft"}
                      size="sm"
                      className="ml-[58px] @min-[720px]/liste:ml-0"
                      disabled={busyId === a.id}
                      aria-label={`${a.isActive ? "Retirer" : "Remettre en ligne"} l'annonce « ${a.title} »`}
                      onClick={() => toggle(a)}
                    >
                      {a.isActive ? "Retirer" : "Remettre en ligne"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </ListPanel>
    </div>
  );
}
