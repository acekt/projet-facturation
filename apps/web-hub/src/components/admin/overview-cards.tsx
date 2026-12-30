import Link from "next/link";
import { TONE_FILL } from "@workspace/ui/components/icon-tile";
import { CardEmpty, SectionCard, cardLinkClassName } from "@workspace/ui/components/section-card";
import { cn } from "@workspace/ui/lib/utils";
import { formatCompact, formatNumber, formatPercent, plural } from "@/lib/format";
import type { PlanShare } from "@/lib/overview";

export interface SyncDay {
  /** « Mar. », « Auj. ». */
  label: string;
  /** Date entière, lue par les lecteurs d'écran et au survol. */
  title: string;
  runs: number;
  errors: number;
  today: boolean;
}

/** Synchronisations des sept derniers jours, le nombre écrit au-dessus de chaque barre. Les échecs sont en haut, en rouge. */
export function SyncWeekCard({ days }: { days: SyncDay[] }) {
  const highest = Math.max(1, ...days.map((day) => day.runs));
  const runs = days.reduce((sum, day) => sum + day.runs, 0);
  const errors = days.reduce((sum, day) => sum + day.errors, 0);
  return (
    <SectionCard
      title="Synchronisations de la semaine"
      hint={
        runs === 0 ? "Aucune sur les sept derniers jours" : errors === 0 ? "Toutes réussies" : (
          <>
            <span aria-hidden="true" className="mr-1.5 inline-block size-2.5 rounded-[3px] bg-corail" />
            {`${plural(errors, "échec")}, ${formatPercent(Math.round(((runs - errors) / runs) * 1000) / 10)} de réussite`}
          </>
        )
      }
    >
      <ol aria-label="Synchronisations par jour" className="flex gap-1.5 pt-2">
        {days.map((day) => (
          <li key={day.title} title={`${day.title}\u00a0: ${plural(day.runs, "synchronisation")}${day.errors > 0 ? `, ${plural(day.errors, "échec")}` : ""}`} className="min-w-0 flex-1">
            <span className="sr-only">{`${day.title}\u00a0: ${plural(day.runs, "synchronisation")}${day.errors > 0 ? `, ${plural(day.errors, "échec")}` : ""}`}</span>
            <span aria-hidden="true" className="flex h-34 flex-col items-center justify-end border-b border-input">
              <span className="pb-1.5 text-sm leading-none font-semibold tabular-nums">{day.runs >= 10_000 ? formatCompact(day.runs) : formatNumber(day.runs)}</span>
              {day.runs > 0 && (
                <span className="flex w-6 max-w-full flex-col gap-0.5" style={{ height: `${Math.max(3, (day.runs / highest) * 80)}%` }}>
                  {day.errors > 0 && <span className="min-h-[3px] rounded-t-[4px] bg-corail" style={{ flex: `${day.errors} 1 0` }} />}
                  {day.runs > day.errors && (
                    <span className={cn("min-h-[3px]", day.errors === 0 && "rounded-t-[4px]", day.today ? "bg-violet" : "bg-violet/42")} style={{ flex: `${day.runs - day.errors} 1 0` }} />
                  )}
                </span>
              )}
            </span>
            <span aria-hidden="true" className={cn("block pt-2 text-center text-xs leading-none", day.today ? "font-bold text-foreground" : "text-muted-foreground")}>{day.label}</span>
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}

/** Entreprises en service par formule. */
export function PlansCard({ plans }: { plans: PlanShare[] }) {
  const most = Math.max(1, ...plans.map((plan) => plan.tenants));
  return (
    <SectionCard title="Formules" action={<Link href="/admin/licences" className={cardLinkClassName}>Gérer</Link>}>
      {plans.length === 0 ? (
        <CardEmpty>Aucune entreprise en service pour le moment.</CardEmpty>
      ) : (
        <ul className="space-y-3.5 pt-1">
          {plans.map((plan) => (
            <li key={plan.id} className="grid grid-cols-[minmax(0,--spacing(23))_minmax(0,1fr)_auto] items-center gap-3 text-sm">
              <span className="truncate text-muted-foreground" title={plan.name}>{plan.name}</span>
              <span aria-hidden="true" className={cn("h-2.5 min-w-1.5 rounded-r-[4px]", TONE_FILL[plan.tone])} style={{ width: `${(plan.tenants / most) * 100}%` }} />
              <span className="min-w-6 text-right font-bold tabular-nums">
                {formatNumber(plan.tenants)}
                <span className="sr-only">{plan.tenants > 1 ? " entreprises" : " entreprise"}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  );
}
