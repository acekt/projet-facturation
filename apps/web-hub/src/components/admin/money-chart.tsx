"use client";

import type { ReactNode } from "react";
import { Table2 } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button } from "@workspace/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { PopoverHeading } from "@workspace/ui/components/popover-parts";
import { SectionCard } from "@workspace/ui/components/section-card";
import { amountAxis } from "@workspace/ui/lib/amount-axis";
import { cn } from "@workspace/ui/lib/utils";
import { formatCompact, formatFcfa, formatNumber } from "@/lib/format";

export interface MoneyDay {
  /** Repère sous l'axe : « Mar. 29 ». */
  label: string;
  /** Date entière, dans la bulle et le tableau. */
  title: string;
  invoiced: number;
  paid: number;
}

const TITLE = "Facturé et encaissé";
const PLOT_HEIGHT = 210;
const SERIES = [
  { key: "invoiced", label: "Facturé", color: "var(--royal)", fill: "bg-royal" },
  { key: "paid", label: "Encaissé", color: "var(--turquoise)", fill: "bg-turquoise" },
] as const;
const TICK = { fontSize: 12, fill: "var(--muted-foreground)" };

function DayCard({ day }: { day: MoneyDay }) {
  return (
    <div className="min-w-52.5 rounded-xl bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg">
      <p className="pb-1 font-bold">{day.title}</p>
      {SERIES.map((s) => (
        <p key={s.key} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-2 text-muted-foreground">
            <span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", s.fill)} />
            {s.label}
          </span>
          <span className="font-semibold whitespace-nowrap tabular-nums">{formatFcfa(day[s.key])}</span>
        </p>
      ))}
    </div>
  );
}

/** Tous les montants du graphique, pour qui ne le survole pas. */
function FiguresTable({ days }: { days: MoneyDay[] }) {
  const cell = "py-1.5 pl-3 text-right whitespace-nowrap";
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
        <thead className="sticky -top-px bg-popover text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 text-left font-medium">Jour</th>
            {SERIES.map((s) => <th key={s.key} scope="col" className="py-2 pl-3 text-right font-medium">{s.label}</th>)}
          </tr>
        </thead>
        <tbody className="[&>tr>*]:border-t [&>tr>*]:border-border">
          {days.map((day) => (
            <tr key={day.title}>
              <th scope="row" className="py-1.5 text-left font-medium whitespace-nowrap">{day.title}</th>
              {SERIES.map((s) => <td key={s.key} className={cell}>{formatNumber(day[s.key])}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky -bottom-px bg-popover [&>tr>*]:border-t-2 [&>tr>*]:border-border">
          <tr className="font-bold">
            <th scope="row" className="py-2 text-left">Total</th>
            {SERIES.map((s) => <td key={s.key} className={cell}>{formatNumber(days.reduce((sum, day) => sum + day[s.key], 0))}</td>)}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/**
 * Montants facturés et encaissés jour par jour, toutes entreprises confondues. En colonnes, comme sur le poste : une courbe
 * inventerait des montants entre deux jours sans mouvement. Tout ce qui s'y voit se lit dans « Tous les chiffres ».
 */
export function MoneyChart({ days, note, className }: { days: MoneyDay[]; note?: ReactNode; className?: string }) {
  const total = (key: "invoiced" | "paid") => days.reduce((sum, day) => sum + day[key], 0);
  const hasData = days.some((day) => day.invoiced !== 0 || day.paid !== 0);
  // Un mois de colonnes sur un téléphone : on resserre les écarts, sinon elles deviennent des traits.
  const crowded = days.length > 14;
  const { ticks, top } = amountAxis(Math.max(0, ...days.flatMap((day) => [day.invoiced, day.paid])));

  return (
    <SectionCard
      className={className}
      title={TITLE}
      hint={
        <span className="flex flex-wrap gap-x-4.5 gap-y-1 pt-0.5">
          {SERIES.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn("h-[3px] w-3.5 rounded-full", s.fill)} />
              {s.label}
            </span>
          ))}
          <span>{`${days.length} derniers jours, toutes entreprises`}</span>
        </span>
      }
      action={
        hasData && (
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="ghost" className="px-3 text-primary has-[>svg]:px-3">
                <Table2 aria-hidden="true" />
                <span className="max-sm:sr-only">Tous les chiffres</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent align="end" className="flex w-100 flex-col overflow-hidden">
              <PopoverHeading title={TITLE} hint="Montants en FCFA, avoirs déduits." />
              <FiguresTable days={days} />
            </PopoverContent>
          </Popover>
        )
      }
    >
      {hasData ? (
        <figure
          aria-label={`Sur ${days.length} jours : ${formatFcfa(total("invoiced"))} facturés, ${formatFcfa(total("paid"))} encaissés.`}
          className="-mx-1 pt-3"
          style={{ height: PLOT_HEIGHT + 12 }}
        >
          <ResponsiveContainer width="100%" height={PLOT_HEIGHT} minWidth={0}>
            <BarChart data={days} accessibilityLayer barGap={crowded ? 1 : 2} barCategoryGap={crowded ? "14%" : "22%"} margin={{ top: 10, right: 6, left: 0, bottom: 4 }}>
              <CartesianGrid vertical={false} syncWithTicks stroke="var(--border)" />
              <XAxis dataKey="label" axisLine={false} tickLine={false} tickMargin={10} minTickGap={12} interval="equidistantPreserveStart" tick={TICK} />
              <YAxis
                width={56}
                domain={[0, top]}
                ticks={ticks}
                interval={0}
                axisLine={false}
                tickLine={false}
                tickMargin={8}
                tick={TICK}
                tickFormatter={(value: number) => formatCompact(value)}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", radius: 6 }}
                isAnimationActive={false}
                content={({ active, payload }) => {
                  const day = payload?.[0]?.payload as MoneyDay | undefined;
                  return active && day ? <DayCard day={day} /> : null;
                }}
              />
              {SERIES.map((s) => (
                <Bar key={s.key} dataKey={s.key} name={s.label} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={18} isAnimationActive={false} />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </figure>
      ) : (
        <div className="mt-3 flex items-center justify-center rounded-xl bg-surface-sunken px-6 text-center text-sm text-muted-foreground" style={{ height: PLOT_HEIGHT }}>
          {`Aucune facture ni aucun règlement sur les ${days.length} derniers jours.`}
        </div>
      )}
      {note && <p className="pt-1 text-sm text-muted-foreground">{note}</p>}
    </SectionCard>
  );
}
