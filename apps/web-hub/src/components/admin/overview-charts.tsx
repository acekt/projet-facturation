"use client";

import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@workspace/ui/components/chart";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { cn } from "@workspace/ui/lib/utils";
import { formatCompact, formatFcfa, formatNumber } from "@/lib/format";

/**
 * Graphiques du Hub (ADR-0106). Les couleurs suivent le thème : le bleu de la marque, écrit en dur, disparaissait sur
 * fond sombre. L'infobulle nomme chaque série et écrit les montants comme le reste de l'écran.
 */
const MONEY_CONFIG = {
  invoiced: { label: "Facturé", color: "var(--primary)" },
  paid: { label: "Encaissé", color: "var(--accent)" },
} satisfies ChartConfig;

const SYNC_CONFIG = {
  success: { label: "Réussies", color: "var(--primary)" },
  errors: { label: "En échec", color: "var(--destructive)" },
} satisfies ChartConfig;

type SimpleConfig = Record<string, { label: string; color: string }>;

function Legend({ config }: { config: SimpleConfig }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground shrink-0">
      {Object.entries(config).map(([key, s]) => (
        <li key={key} className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden="true" />
          {s.label}
        </li>
      ))}
    </ul>
  );
}

const tooltipRow = (config: SimpleConfig, format: (n: number) => string) =>
  function TooltipRow(value: unknown, name: unknown) {
    const series = config[String(name)];
    return (
      <div className="flex w-full items-center justify-between gap-4">
        <span className="flex items-center gap-1.5 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ backgroundColor: series?.color }} aria-hidden="true" />
          {series?.label ?? String(name)}
        </span>
        <span className="font-medium tabular-nums text-foreground">{format(Number(value))}</span>
      </div>
    );
  };

function ChartCard({ title, description, config, empty, summary, className, children }: {
  title: string;
  description: string;
  config: SimpleConfig;
  /** Texte affiché à la place d'un graphique sans aucune donnée. */
  empty: string | null;
  /** Résumé lu par un lecteur d'écran. */
  summary: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn("gap-4 shadow-sm min-w-0", className)}>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <CardTitle className="text-base font-bold">{title}</CardTitle>
            <CardDescription className="text-xs">{description}</CardDescription>
          </div>
          {!empty && <Legend config={config} />}
        </div>
      </CardHeader>
      <CardContent className="min-w-0">
        {empty ? (
          <p className="h-[260px] flex items-center justify-center text-center text-xs text-muted-foreground">{empty}</p>
        ) : (
          <div role="img" aria-label={summary}>{children}</div>
        )}
      </CardContent>
    </Card>
  );
}

const AXIS = { tickLine: false, axisLine: false, tickMargin: 8, fontSize: 11 } as const;

export function RevenueTrendChart({ data, days, className }: {
  data: Array<{ label: string; title: string; invoiced: number; paid: number }>;
  days: number;
  className?: string;
}) {
  const total = (key: "invoiced" | "paid") => data.reduce((sum, d) => sum + d[key], 0);
  const isEmpty = data.every((d) => !d.invoiced && !d.paid);
  return (
    <ChartCard
      className={className}
      title="Facturé et encaissé"
      description={`Toutes les entreprises, sur les ${days} derniers jours`}
      config={MONEY_CONFIG}
      empty={isEmpty ? `Aucune facture ni aucun règlement sur les ${days} derniers jours.` : null}
      summary={`Sur ${days} jours : ${formatFcfa(total("invoiced"))} facturés, ${formatFcfa(total("paid"))} encaissés.`}
    >
      <ChartContainer config={MONEY_CONFIG} className="h-[260px] w-full aspect-auto min-w-0">
        <AreaChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            {(["invoiced", "paid"] as const).map((key) => (
              <linearGradient key={key} id={`hub-fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="5%" stopColor={MONEY_CONFIG[key].color} stopOpacity={0.35} />
                <stop offset="95%" stopColor={MONEY_CONFIG[key].color} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border/40" />
          <XAxis dataKey="label" minTickGap={16} {...AXIS} />
          <YAxis width={56} tickFormatter={formatCompact} {...AXIS} />
          <ChartTooltip
            content={<ChartTooltipContent labelFormatter={(_, payload) => payload?.[0]?.payload?.title} formatter={tooltipRow(MONEY_CONFIG, formatFcfa)} />}
          />
          {(["invoiced", "paid"] as const).map((key) => (
            <Area key={key} type="monotone" dataKey={key} stroke={MONEY_CONFIG[key].color} strokeWidth={2} fill={`url(#hub-fill-${key})`} />
          ))}
        </AreaChart>
      </ChartContainer>
    </ChartCard>
  );
}

export function SyncHealthChart({ data, days }: {
  data: Array<{ label: string; title: string; success: number; errors: number }>;
  days: number;
}) {
  const total = (key: "success" | "errors") => data.reduce((sum, d) => sum + d[key], 0);
  const isEmpty = data.every((d) => !d.success && !d.errors);
  return (
    <ChartCard
      title="Synchronisations des postes"
      description={`Réussies et en échec, sur les ${days} derniers jours`}
      config={SYNC_CONFIG}
      empty={isEmpty ? `Aucune synchronisation sur les ${days} derniers jours.` : null}
      summary={`Sur ${days} jours : ${formatNumber(total("success"))} synchronisations réussies, ${formatNumber(total("errors"))} en échec.`}
    >
      <ChartContainer config={SYNC_CONFIG} className="h-[260px] w-full aspect-auto min-w-0">
        <BarChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border/40" />
          <XAxis dataKey="label" {...AXIS} />
          <YAxis width={40} allowDecimals={false} tickFormatter={formatCompact} {...AXIS} />
          <ChartTooltip
            content={<ChartTooltipContent labelFormatter={(_, payload) => payload?.[0]?.payload?.title} formatter={tooltipRow(SYNC_CONFIG, formatNumber)} />}
          />
          <Bar dataKey="success" fill={SYNC_CONFIG.success.color} radius={[4, 4, 0, 0]} maxBarSize={32} />
          <Bar dataKey="errors" fill={SYNC_CONFIG.errors.color} radius={[4, 4, 0, 0]} maxBarSize={32} />
        </BarChart>
      </ChartContainer>
    </ChartCard>
  );
}
