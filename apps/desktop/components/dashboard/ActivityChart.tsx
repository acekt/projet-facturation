"use client"

import * as React from "react"
import { useReducedMotion } from "framer-motion"
import { CalendarDays, ChartSpline, Check, ChevronDown, Table2, type LucideIcon } from "lucide-react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import type { Tone } from "@workspace/ui/components/icon-tile"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverChoice, PopoverHeading, PopoverRule } from "@workspace/ui/components/popover-parts"
import { SectionCard } from "@/components/features/common/SectionCard"
import type { CashflowPoint } from "@/lib/types/api"
import { cn, formatCurrency, formatNumberOnly } from "@/lib/utils"
import { amountAxis, formatCompactAmount } from "@/lib/utils/dashboard-period"

type SeriesKey = "income" | "expense" | "revenue" | "collected"
type SeriesTone = "turquoise" | "ambre" | "royal"

export interface ChartSeries {
  key: SeriesKey
  label: string
  tone: SeriesTone
}

export interface ChartView {
  id: string
  /** Choix affiché quand la carte propose plusieurs montants. */
  label: string
  icon: LucideIcon
  tone: Tone
  series: ChartSeries[]
  /** Colonne et ligne « solde » : première série moins la seconde. */
  balance?: string
  empty: string
}

export interface ChartScope {
  id: string
  label: string
  hint?: string
  points: CashflowPoint[]
  /** Un montant par jour se lit en colonnes : une courbe inventerait des valeurs entre deux jours sans mouvement. */
  columns?: boolean
}

const PLOT_HEIGHT = 220
const LABEL_GAP = 16
const FILL: Record<SeriesTone, string> = { turquoise: "bg-turquoise", ambre: "bg-ambre", royal: "bg-royal" }

const valueOf = (point: CashflowPoint, key: SeriesKey) => Number(point[key] ?? 0) || 0
const highestOf = (points: CashflowPoint[], view: ChartView) => Math.max(0, ...points.flatMap((point) => view.series.map((s) => valueOf(point, s.key))))

/** Point final d'une courbe et sa valeur écrite à côté : le dernier chiffre se lit sans survol. */
function endMark(lastIndex: number, tone: SeriesTone, shift: number) {
  return function EndMark({ cx, cy, index, value }: { cx?: number; cy?: number; index?: number; value?: number | number[] }) {
    if (index !== lastIndex || cx === undefined || cy === undefined) return <g key={index} />
    const amount = Array.isArray(value) ? value[1] : Number(value ?? 0)
    return (
      <g key={index}>
        <circle cx={cx} cy={cy} r={5} fill={`var(--${tone})`} stroke="var(--card)" strokeWidth={2.5} />
        <text x={cx + 11} y={cy + shift} dy=".35em" fontSize={13} fontWeight={700} fill="var(--foreground)">
          {formatCompactAmount(amount, 2)}
        </text>
      </g>
    )
  }
}

/** Écarte deux étiquettes de fin trop proches pour se lire. */
function labelShifts(points: CashflowPoint[], series: ChartSeries[]): number[] {
  const last = points.at(-1)
  if (!last || series.length < 2) return series.map(() => 0)
  const [a, b] = series.map((s) => valueOf(last, s.key))
  const { top } = amountAxis(Math.max(...points.flatMap((p) => series.map((s) => valueOf(p, s.key)))))
  const gap = (Math.abs(a - b) / top) * (PLOT_HEIGHT - 40)
  if (gap >= LABEL_GAP) return [0, 0]
  const move = (LABEL_GAP - gap) / 2
  return a >= b ? [-move, move] : [move, -move]
}

function FiguresTable({ points, view }: { points: CashflowPoint[]; view: ChartView }) {
  const rows = points.map((point) => ({ label: point.label, values: view.series.map((s) => valueOf(point, s.key)) }))
  const totals = view.series.map((_, column) => rows.reduce((sum, row) => sum + row.values[column], 0))
  const columns = [...view.series.map((s) => s.label), ...(view.balance ? [view.balance] : [])]
  const withBalance = (values: number[]) => (view.balance ? [...values, values[0] - values[1]] : values)
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <table className="w-full border-separate border-spacing-0 text-sm tabular-nums">
        <thead className="sticky -top-px bg-popover text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 text-left font-medium">
              Date
            </th>
            {columns.map((column) => (
              <th key={column} scope="col" className="py-2 pl-3 text-right font-medium">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr>*]:border-t [&>tr>*]:border-border">
          {rows.map((row, index) => (
            <tr key={`${row.label}-${index}`}>
              <th scope="row" className="py-1.5 text-left font-medium whitespace-nowrap">
                {row.label}
              </th>
              {withBalance(row.values).map((value, column) => (
                <td key={column} className="py-1.5 pl-3 text-right whitespace-nowrap">
                  {formatNumberOnly(value)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot className="sticky -bottom-px bg-popover [&>tr>*]:border-t-2 [&>tr>*]:border-border">
          <tr className="font-bold">
            <th scope="row" className="py-2 text-left">
              Total
            </th>
            {withBalance(totals).map((value, column) => (
              <td key={column} className="py-2 pl-3 text-right whitespace-nowrap">
                {formatNumberOnly(value)}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
    </div>
  )
}

interface PlotProps {
  points: CashflowPoint[]
  view: ChartView
  /** Donnés par ResponsiveContainer. */
  width?: number
  height?: number
}

const AXIS_TICK = { fontSize: 12, fill: "var(--muted-foreground)" }

/** Repères communs aux deux dessins. Des éléments, pas un composant : recharts ne reconnaît que ses propres enfants directs. */
function axes(points: CashflowPoint[], view: ChartView, cursor: React.ComponentProps<typeof Tooltip>["cursor"], animated: boolean) {
  const { ticks, top } = amountAxis(highestOf(points, view))
  return [
    <CartesianGrid key="grille" vertical={false} syncWithTicks stroke="var(--border)" />,
    <XAxis key="x" dataKey="label" axisLine={false} tickLine={false} tickMargin={10} minTickGap={12} interval="equidistantPreserveStart" tick={AXIS_TICK} />,
    <YAxis
      key="y"
      width={52}
      domain={[0, top]}
      ticks={ticks}
      interval={0}
      axisLine={false}
      tickLine={false}
      tickMargin={8}
      tick={AXIS_TICK}
      tickFormatter={(value: number) => formatCompactAmount(value)}
    />,
    <Tooltip
      key="bulle"
      cursor={cursor}
      isAnimationActive={animated}
      animationDuration={150}
      content={({ active, payload }) => {
        const point = payload?.[0]?.payload as CashflowPoint | undefined
        return active && point ? <PointCard point={point} view={view} /> : null
      }}
    />,
  ]
}

function LinesPlot({ points, view, width, height }: PlotProps) {
  const animated = !useReducedMotion()
  const gradientId = React.useId()
  const shifts = labelShifts(points, view.series)
  return (
    <AreaChart width={width} height={height} data={points} accessibilityLayer margin={{ top: 10, right: 62, left: 0, bottom: 4 }}>
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={`var(--${view.series[0].tone})`} stopOpacity={0.24} />
          <stop offset="100%" stopColor={`var(--${view.series[0].tone})`} stopOpacity={0} />
        </linearGradient>
      </defs>
      {axes(points, view, { stroke: "var(--muted-foreground)", strokeOpacity: 0.55 }, animated)}
      {/* La seconde courbe est dessinée d'abord : le dégradé de la première ne la couvre pas. */}
      {view.series
        .map((s, index) => (
          <Area
            key={s.key}
            type="monotone"
            dataKey={s.key}
            name={s.label}
            stroke={`var(--${s.tone})`}
            strokeWidth={2.25}
            strokeLinecap="round"
            fill={index === 0 ? `url(#${gradientId})` : "transparent"}
            fillOpacity={1}
            dot={endMark(points.length - 1, s.tone, shifts[index])}
            activeDot={{ r: 6, stroke: "var(--card)", strokeWidth: 2.5, fill: `var(--${s.tone})` }}
            isAnimationActive={animated}
            animationDuration={420}
            animationEasing="ease-out"
          />
        ))
        .reverse()}
    </AreaChart>
  )
}

function ColumnsPlot({ points, view, width, height }: PlotProps) {
  const animated = !useReducedMotion()
  return (
    <BarChart width={width} height={height} data={points} accessibilityLayer barGap={2} barCategoryGap="22%" margin={{ top: 10, right: 6, left: 0, bottom: 4 }}>
      {axes(points, view, { fill: "var(--muted)", radius: 6 }, animated)}
      {view.series.map((s) => (
        <Bar
          key={s.key}
          dataKey={s.key}
          name={s.label}
          fill={`var(--${s.tone})`}
          radius={[4, 4, 0, 0]}
          maxBarSize={14}
          isAnimationActive={animated}
          animationDuration={320}
          animationEasing="ease-out"
        />
      ))}
    </BarChart>
  )
}

/** Choix de ce que montre le graphique. Absent quand il n'y a rien à choisir. */
function ChartMenu({
  views,
  view,
  onView,
  scopes,
  scope,
  onScope,
}: {
  views: readonly ChartView[]
  view: ChartView
  onView: (id: string) => void
  scopes: readonly ChartScope[]
  scope: ChartScope
  onScope: (id: string) => void
}) {
  const [open, setOpen] = React.useState(false)
  if (views.length < 2 && scopes.length < 2) return null
  const check = <Check className="size-4.5 text-primary" />
  const pick = (action: () => void) => () => {
    action()
    setOpen(false)
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" aria-label={`Contenu du graphique : ${view.label.toLowerCase()}, ${scope.label.toLowerCase()}`}>
          {scope.label}
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 px-2 pt-4 pb-3">
        <PopoverHeading className="px-2.5 pb-2" title="Ce que montre le graphique" />
        {scopes.length > 1 &&
          scopes.map((s) => (
            <PopoverChoice
              key={s.id}
              icon={s.columns ? CalendarDays : ChartSpline}
              tone={s.columns ? "ambre" : "turquoise"}
              title={s.label}
              hint={s.hint}
              aria-pressed={s.id === scope.id}
              onClick={pick(() => onScope(s.id))}
              end={s.id === scope.id ? check : undefined}
            />
          ))}
        {scopes.length > 1 && views.length > 1 && <PopoverRule className="mx-2.5" />}
        {views.length > 1 &&
          views.map((v) => (
            <PopoverChoice
              key={v.id}
              icon={v.icon}
              tone={v.tone}
              title={v.label}
              aria-pressed={v.id === view.id}
              onClick={pick(() => onView(v.id))}
              end={v.id === view.id ? check : undefined}
            />
          ))}
      </PopoverContent>
    </Popover>
  )
}

/** Montants au fil du temps. Tout ce qui s'y voit se lit aussi dans « Tous les chiffres ». */
export function ActivityChart({ title, scopes, views }: { title: string; scopes: readonly ChartScope[]; views: readonly ChartView[] }) {
  const [viewId, setViewId] = React.useState<string | null>(null)
  const [scopeId, setScopeId] = React.useState<string | null>(null)
  const view = views.find((v) => v.id === viewId) ?? views[0]
  // Une durée choisie qui n'est plus proposée (la période de la page a changé) laisse place à la première.
  const scope = scopes.find((s) => s.id === scopeId) ?? scopes[0]
  const { points } = scope
  const hasData = points.some((point) => view.series.some((s) => valueOf(point, s.key) !== 0))
  const Plot = scope.columns ? ColumnsPlot : LinesPlot

  return (
    <SectionCard
      title={title}
      hint={
        <span className="flex flex-wrap gap-x-4.5 gap-y-1 pt-0.5">
          {view.series.map((s) => (
            <span key={s.key} className="inline-flex items-center gap-2">
              <span aria-hidden="true" className={cn("h-[3px] w-3.5 rounded-full", FILL[s.tone])} />
              {s.label}
            </span>
          ))}
        </span>
      }
      action={
        <div className="flex flex-wrap items-center gap-2 pt-0.5">
          {hasData && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="ghost" className="px-3 text-primary has-[>svg]:px-3">
                  <Table2 aria-hidden="true" />
                  Tous les chiffres
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="flex w-100 flex-col overflow-hidden">
                <PopoverHeading title={title} hint={`${scope.label}, montants en FCFA.`} />
                <FiguresTable points={points} view={view} />
              </PopoverContent>
            </Popover>
          )}
          <ChartMenu views={views} view={view} onView={setViewId} scopes={scopes} scope={scope} onScope={setScopeId} />
        </div>
      }
    >
      {hasData ? (
        <figure
          aria-label={`${title}, ${scope.label.toLowerCase()} : ${view.series.map((s) => s.label.toLowerCase()).join(" et ")}`}
          className="-mx-1 pt-3"
          style={{ height: PLOT_HEIGHT + 12 }}
        >
          <ResponsiveContainer key={`${scope.id}-${view.id}`} width="100%" height={PLOT_HEIGHT} minWidth={0}>
            <Plot points={points} view={view} />
          </ResponsiveContainer>
        </figure>
      ) : (
        <div className="mt-3 flex items-center justify-center rounded-xl bg-surface-sunken px-6 text-center text-sm text-muted-foreground" style={{ height: PLOT_HEIGHT }}>
          {view.empty}
        </div>
      )}
    </SectionCard>
  )
}

function PointCard({ point, view }: { point: CashflowPoint; view: ChartView }) {
  const values = view.series.map((s) => valueOf(point, s.key))
  return (
    <div className="min-w-52.5 rounded-xl bg-popover px-4 py-3 text-sm text-popover-foreground shadow-lg">
      <p className="pb-1 font-bold">{point.label}</p>
      {view.series.map((s, index) => (
        <p key={s.key} className="flex items-center justify-between gap-5 py-0.5">
          <span className="flex items-center gap-2 text-muted-foreground">
            <span aria-hidden="true" className={cn("size-2.5 rounded-[3px]", FILL[s.tone])} />
            {s.label}
          </span>
          <span className="font-semibold whitespace-nowrap tabular-nums">{formatCurrency(values[index])}</span>
        </p>
      ))}
      {view.balance && (
        <p className="mt-1 flex items-center justify-between gap-5 border-t border-border pt-1.5">
          <span className="text-muted-foreground">{view.balance}</span>
          <span className="font-bold whitespace-nowrap tabular-nums">{formatCurrency(values[0] - values[1])}</span>
        </p>
      )}
    </div>
  )
}
