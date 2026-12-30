"use client";

import { Check, CircleCheck, CloudAlert, Gauge, RefreshCw, Timer } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { KpiCell, KpiSlab } from "@workspace/ui/components/kpi-slab";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { cn } from "@workspace/ui/lib/utils";
import { ListPanel, usePagedRows } from "@/components/admin/list-controls";
import { formatDateTime, formatDuration, formatNumber, formatPercent, plural } from "@/lib/format";
import type { DetailedSyncFleetData, SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { RUNS_SHOWN, runErrorText } from "@/lib/sync-runs";
import type { LiveState } from "@/lib/use-live-runs";

interface RunListProps {
  runs: SyncRunDetail[];
  /** Nom du poste qui a lancé cette synchronisation. */
  deviceOf: (run: SyncRunDetail) => string;
  onOpen: (run: SyncRunDetail) => void;
}

const successTone = (rate: number | null): Tone => (rate === null ? "neutre" : rate >= 95 ? "turquoise" : rate >= 80 ? "ambre" : "corail");

/** Les synchronisations des dernières 24 heures, en chiffres. */
export function SyncFigures({ summary }: { summary: DetailedSyncFleetData["summary"] }) {
  const { successRate24h, errorsLast24h, runsLast24h, avgDurationMs, p95DurationMs, totalPushedLast24h, totalPulledLast24h } = summary;
  const none = runsLast24h === 0;
  return (
    <KpiSlab flat aria-label="Synchronisations des dernières 24 heures">
      <KpiCell
        compact
        icon={CircleCheck}
        tone={successTone(successRate24h)}
        label="Réussite sur 24 heures"
        value={none ? "Aucune donnée" : formatPercent(successRate24h)}
        note={none ? "Aucune synchronisation" : errorsLast24h === 0 ? "Aucun échec" : plural(errorsLast24h, "échec")}
      />
      <KpiCell compact icon={RefreshCw} tone="royal" label="Synchronisations" value={formatNumber(runsLast24h)} note="Sur les dernières 24 heures" />
      <KpiCell
        compact
        icon={Gauge}
        tone="violet"
        label="Éléments échangés"
        value={formatNumber(totalPushedLast24h + totalPulledLast24h)}
        note={`${plural(totalPushedLast24h, "envoyé")}, ${plural(totalPulledLast24h, "reçu")}`}
      />
      <KpiCell
        compact
        icon={Timer}
        tone="ambre"
        label="Durée moyenne"
        value={avgDurationMs > 0 ? formatDuration(avgDurationMs) : "Aucune donnée"}
        note={p95DurationMs > 0 ? `95\u00a0% durent ${formatDuration(p95DurationMs)} ou moins` : "Aucune synchronisation"}
      />
    </KpiSlab>
  );
}

const LIVE_TEXT: Record<LiveState, string> = {
  on: "En direct\u00a0: une nouvelle synchronisation apparaît ici sans recharger la page.",
  connecting: "Connexion au suivi en direct",
  off: "Suivi en direct indisponible. Le bouton «\u00a0Actualiser\u00a0» met la liste à jour.",
};

const COLUMN = {
  date: "hidden @min-[620px]/liste:table-cell",
  exchanged: "hidden @min-[780px]/liste:table-cell",
  duration: "hidden @min-[900px]/liste:table-cell",
};

export function RunList({ runs, deviceOf, onOpen, live }: RunListProps & { live: LiveState }) {
  const { pageRows, pager } = usePagedRows(runs, "", ["synchronisation", "synchronisations"]);
  return (
    <div className="space-y-3">
      <ListPanel
        label="Dernières synchronisations"
        toolbar={
          <p role="status" className="flex items-center gap-2.5 px-1.5 text-sm text-muted-foreground">
            <span aria-hidden="true" className={cn("size-2.5 shrink-0 rounded-full", live === "on" ? "bg-turquoise ring-4 ring-turquoise-soft" : "bg-neutre-soft ring-1 ring-border")} />
            {LIVE_TEXT[live]}
          </p>
        }
        pager={runs.length > 0 && pager}
      >
        {runs.length === 0 ? (
          <EmptyState icon={RefreshCw} title="Aucune synchronisation" description="La première apparaîtra ici dès qu'un poste sera relié au Cloud." />
        ) : (
          <DataTable variant="list" aria-label="Synchronisations">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Entreprise</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.date}>Date</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className={COLUMN.exchanged}>Envoyés</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className={COLUMN.exchanged}>Reçus</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className={COLUMN.duration}>Durée</DataTableHeaderCell>
                <DataTableHeaderCell>Résultat</DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {pageRows.map((run) => (
                <DataTableRow key={run.id}>
                  <LeadCell
                    media={<IconBubble icon={run.errorCount > 0 ? CloudAlert : RefreshCw} tone={run.errorCount > 0 ? "corail" : "turquoise"} className="size-[38px]" />}
                    title={run.tenantName}
                    titleText={run.tenantName}
                    subtitle={<>{deviceOf(run)}<span className="@min-[620px]/liste:hidden">{`, ${formatDateTime(run.createdAt)}`}</span></>}
                    onOpen={() => onOpen(run)}
                  />
                  <DateCell className={COLUMN.date}>{formatDateTime(run.createdAt)}</DateCell>
                  <DataTableCell align="right" className={cn(COLUMN.exchanged, "tabular-nums")}>{formatNumber(run.pushed)}</DataTableCell>
                  <DataTableCell align="right" className={cn(COLUMN.exchanged, "tabular-nums")}>{formatNumber(run.pulled)}</DataTableCell>
                  <DataTableCell
                    align="right"
                    className={cn(COLUMN.duration, "whitespace-nowrap tabular-nums", run.durationMs > 5000 ? "text-corail-ink" : run.durationMs > 2000 && "text-ambre-ink")}
                  >
                    {formatDuration(run.durationMs)}
                  </DataTableCell>
                  <DataTableCell>
                    {run.errorCount > 0
                      ? <StatusPill tone="corail" icon={CloudAlert}>{plural(run.errorCount, "erreur")}</StatusPill>
                      : <StatusPill tone="turquoise" icon={Check}>Réussie</StatusPill>}
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>
      {runs.length >= RUNS_SHOWN && <p className="px-1 text-sm text-muted-foreground">{`Seules les ${RUNS_SHOWN} plus récentes sont affichées.`}</p>}
    </div>
  );
}

/** Échecs des sept derniers jours, avec le premier message du poste. */
export function FailureList({ runs, deviceOf, onOpen }: RunListProps) {
  const { pageRows, pager } = usePagedRows(runs, "", ["échec", "échecs"]);
  if (runs.length === 0) {
    return (
      <ListPanel label="Échecs des 7 derniers jours">
        <EmptyState icon={CircleCheck} illustration="bouclier" title="Aucun échec" description="Toutes les synchronisations des 7 derniers jours ont réussi." />
      </ListPanel>
    );
  }
  return (
    <div className="space-y-3">
      <p className="px-1 text-sm text-pretty text-muted-foreground">
        {`Synchronisations en échec des 7 derniers jours${runs.length >= RUNS_SHOWN ? `, les ${RUNS_SHOWN} plus récentes` : ""}. Chaque poste recommence seul au cycle suivant.`}
      </p>
      <ListPanel label="Échecs des 7 derniers jours" pager={pager} className="pt-1.5">
        <ul className="px-2.5 pb-2">
          {pageRows.map((run) => (
            <li key={run.id} className="border-t border-border first:border-t-0">
              <button
                type="button"
                onClick={() => onOpen(run)}
                className="flex w-full cursor-pointer items-start gap-3.5 rounded-xl px-3.5 py-3.5 text-left transition-colors hover:bg-surface-hover focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-ring"
              >
                <IconBubble icon={CloudAlert} tone="corail" className="size-[38px]" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-baseline justify-between gap-x-4">
                    <span className="min-w-0 text-[15px] leading-snug font-semibold break-words">{run.tenantName}</span>
                    <span className="text-[13.5px] whitespace-nowrap text-muted-foreground tabular-nums">{formatDateTime(run.createdAt)}</span>
                  </span>
                  <span className="line-clamp-2 text-sm break-words text-corail-ink">
                    {run.errors.length > 0 ? runErrorText(run.errors[0]) : "Le poste n'a pas transmis le détail de l'erreur."}
                  </span>
                  <span className="block text-[13.5px] text-muted-foreground">
                    {`${deviceOf(run)}${run.errorCount > 1 ? `, et ${plural(run.errorCount - 1, "autre erreur", "autres erreurs")}` : ""}`}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ListPanel>
    </div>
  );
}
