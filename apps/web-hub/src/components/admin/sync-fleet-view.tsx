"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2, Laptop, Moon, RefreshCcw } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { EmptyRow, ExportButton, FilterChips, RefreshButton, SearchField, SectionTabs, usePagedRows } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { matchesSearch } from "@/lib/search";
import { HubPageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { ToneBadge } from "@/components/admin/tone-badge";
import { downloadCsv, formatDateTime, formatDuration, formatNumber, formatPercent, formatRelative, plural } from "@/lib/format";
import type { DetailedSyncFleetData, SyncDeviceDetail, SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { DEVICE_STATUS, STALENESS } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";
import { createClient } from "@/utils/supabase/client";

type Tab = "devices" | "runs" | "errors";
type DeviceFilter = "all" | SyncDeviceDetail["stalenessCategory"] | "error";
const DEVICE_FILTERS: DeviceFilter[] = ["all", "active_24h", "moderate_7d", "stale_gt_7d", "error"];
const RUNS_SHOWN = 100;

const deviceLabel = (d: { deviceName?: string | null; deviceId: string }) => d.deviceName || `Poste ${d.deviceId.slice(0, 8)}`;
const systemLabel = (d: { os: string | null; appVersion: string | null }) => [d.os, d.appVersion && `version ${d.appVersion}`].filter(Boolean).join(", ") || "Non communiqué";
const matchesFilter = (d: SyncDeviceDetail, f: DeviceFilter) => f === "all" || (f === "error" ? d.lastStatus === "error" : d.stalenessCategory === f);
/** Le poste envoie des phrases ; une entrée d'une ancienne version peut être un objet. */
const errorText = (e: unknown) => (typeof e === "string" ? e : ((e as { message?: string } | null)?.message ?? JSON.stringify(e)));

function mergeRuns(incoming: SyncRunDetail[], loaded: SyncRunDetail[]): SyncRunDetail[] {
  const seen = new Set<string>();
  return [...incoming, ...loaded]
    .filter((r) => !seen.has(r.id) && !!seen.add(r.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, RUNS_SHOWN);
}

export function SyncFleetView({ initialData }: { initialData: DetailedSyncFleetData }) {
  const { summary, devices, recentRuns, recentErrors } = initialData;
  // Synchronisations reçues en direct depuis l'ouverture de la page : conservées quand la page se rafraîchit.
  const [incoming, setIncoming] = useState<SyncRunDetail[]>([]);
  const [live, setLive] = useState<"connecting" | "on" | "off">("connecting");
  const [tab, setTab] = useState<Tab>("devices");
  const [filter, setFilter] = useState<DeviceFilter>("all");
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SyncRunDetail | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  useUrlAction("tab", (value) => setTab(value === "errors" ? "errors" : value === "runs" ? "runs" : "devices"));
  useUrlAction("status", (value) => {
    if ((DEVICE_FILTERS as string[]).includes(value)) {
      setTab("devices");
      setFilter(value as DeviceFilter);
    }
  });

  const tenantNames = useRef(new Map<string, string>());
  useEffect(() => {
    tenantNames.current = new Map(devices.map((d) => [d.tenantId, d.tenantName]));
  }, [devices]);

  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel("sync_runs_live_feed")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "sync_runs" }, (payload: any) => {
        const row = payload.new;
        if (!row) return;
        const run: SyncRunDetail = {
          id: row.id,
          tenantId: row.tenant_id,
          tenantName: tenantNames.current.get(row.tenant_id) || "Nouvelle entreprise",
          deviceId: row.device_id,
          startedAt: row.started_at,
          completedAt: row.completed_at,
          durationMs: Number(row.duration_ms) || 0,
          pushed: Number(row.pushed) || 0,
          pulled: Number(row.pulled) || 0,
          deleted: Number(row.deleted) || 0,
          skipped: Number(row.skipped) || 0,
          errorCount: Number(row.error_count) || 0,
          errors: Array.isArray(row.errors) ? row.errors : [],
          appVersion: row.app_version || null,
          os: row.os || null,
          createdAt: row.created_at || new Date().toISOString(),
        };
        setIncoming((prev) => [run, ...prev].slice(0, RUNS_SHOWN));
      })
      .subscribe((status: string) => {
        if (status === "SUBSCRIBED") setLive("on");
        // Sans ce cas, l'écran affichait « Connexion… » pour toujours quand le direct était refusé ou coupé.
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") setLive("off");
      });
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  const runs = useMemo(() => mergeRuns(incoming, recentRuns), [incoming, recentRuns]);
  const errors = useMemo(() => mergeRuns(incoming.filter((r) => r.errorCount > 0), recentErrors), [incoming, recentErrors]);
  const names = useMemo(() => new Map(devices.map((d) => [`${d.tenantId}:${d.deviceId}`, deviceLabel(d)])), [devices]);
  const runDevice = (r: SyncRunDetail) => names.get(`${r.tenantId}:${r.deviceId}`) ?? deviceLabel({ deviceId: r.deviceId });

  const rows = devices.filter((d) => matchesFilter(d, filter) && matchesSearch([deviceLabel(d), d.tenantName, d.os, d.appVersion, d.deviceId], search));
  const { pageRows, pager } = usePagedRows(rows, `${filter}|${search}`, ["poste", "postes"]);
  const { pageRows: runRows, pager: runPager } = usePagedRows(runs, "", ["synchronisation", "synchronisations"]);
  const count = (f: DeviceFilter) => devices.filter((d) => matchesFilter(d, f)).length;

  const exportCsv = () =>
    downloadCsv(
      "postes",
      ["Poste", "Entreprise", "Système", "Version", "État", "Activité", "Vu pour la dernière fois", "Dernière synchronisation", "Identifiant du poste"],
      rows.map((d) => [
        deviceLabel(d), d.tenantName, d.os ?? "", d.appVersion ?? "", (DEVICE_STATUS[d.lastStatus] ?? DEVICE_STATUS.pending).label,
        STALENESS[d.stalenessCategory], formatDateTime(d.lastSeenAt), d.lastSyncAt ? formatDateTime(d.lastSyncAt) : "Jamais", d.deviceId,
      ]),
    );

  const showDetail = (run: SyncRunDetail) => {
    setSelected(run);
    setIsDetailOpen(true);
  };

  return (
    <div className="space-y-6">
      <HubPageHeader icon={Laptop} title="Postes et synchronisation" description="Postes installés chez les entreprises, dernières synchronisations et erreurs.">
        <RefreshButton />
        <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard
          title="Postes"
          value={formatNumber(summary.totalDevices)}
          variant="indigo"
          icon={<Laptop className="h-4 w-4" aria-hidden="true" />}
          description={summary.totalDevices > 0 ? `${plural(summary.activeLast24h, "vu")} ces dernières 24 heures` : "Aucun poste relié pour le moment"}
        />
        <KpiCard title="Sans nouvelle depuis plus de 7 jours" value={formatNumber(summary.stale7d)} variant={summary.stale7d > 0 ? "amber" : "emerald"} icon={<Moon className="h-4 w-4" aria-hidden="true" />} description="Leurs dernières factures ne sont peut-être pas sauvegardées" />
        <KpiCard
          title="Postes en erreur"
          value={formatNumber(summary.errorDevices)}
          variant={summary.errorDevices > 0 ? "rose" : "emerald"}
          icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          description={summary.errorsLast24h > 0 ? `${plural(summary.errorsLast24h, "synchronisation")} en échec sur 24 heures` : "Aucun échec sur 24 heures"}
        />
        <KpiCard
          title="Réussite sur 24 heures"
          value={formatPercent(summary.successRate24h)}
          variant={summary.successRate24h === null ? "default" : summary.successRate24h >= 95 ? "emerald" : summary.successRate24h >= 80 ? "amber" : "rose"}
          icon={<RefreshCcw className="h-4 w-4" aria-hidden="true" />}
          description={
            summary.runsLast24h === 0
              ? "Aucune synchronisation sur 24 heures"
              : `${plural(summary.runsLast24h, "synchronisation")}, durée moyenne ${formatDuration(summary.avgDurationMs)} (95 % sous ${formatDuration(summary.p95DurationMs)})`
          }
        />
      </div>

      <SectionTabs<Tab>
        label="Postes et synchronisation"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "devices", label: "Postes", count: devices.length },
          { value: "runs", label: "Dernières synchronisations", count: runs.length },
          { value: "errors", label: "Erreurs", count: errors.length },
        ]}
      />

      {tab === "devices" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <SearchField value={search} onChange={setSearch} placeholder="Poste, entreprise, système ou version…" />
            <FilterChips<DeviceFilter>
              label="Filtrer les postes"
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: "Tous", count: devices.length },
                { value: "active_24h", label: "Moins de 24 h", count: count("active_24h") },
                { value: "moderate_7d", label: "1 à 7 jours", count: count("moderate_7d") },
                { value: "stale_gt_7d", label: "Plus de 7 jours", count: count("stale_gt_7d") },
                { value: "error", label: "En erreur", count: count("error") },
              ]}
            />
          </div>
          <div className={TABLE.wrap}>
            <div className={TABLE.scroll}>
              <table className={TABLE.table}>
                <thead>
                  <tr className={TABLE.head}>
                    <th className={TABLE.th}>Poste</th>
                    <th className={TABLE.th}>Entreprise</th>
                    <th className={TABLE.th}>Système et version</th>
                    <th className={TABLE.th}>Vu pour la dernière fois</th>
                    <th className={TABLE.th}>Dernière synchronisation</th>
                    <th className={TABLE.th}>État</th>
                    <th className={TABLE.thRight}>Actions</th>
                  </tr>
                </thead>
                <tbody className={TABLE.body}>
                  {pageRows.map((d) => {
                    const status = DEVICE_STATUS[d.lastStatus] ?? DEVICE_STATUS.pending;
                    return (
                      <tr key={`${d.tenantId}:${d.deviceId}`} className={TABLE.row}>
                        <td className={`${TABLE.td} font-medium text-foreground`} title={`Identifiant : ${d.deviceId}`}>{deviceLabel(d)}</td>
                        <td className={TABLE.td}>
                          <Link href={`/admin/tenants/${d.tenantId}`} className="text-foreground hover:text-primary hover:underline">{d.tenantName}</Link>
                        </td>
                        <td className={`${TABLE.td} text-muted-foreground`}>{systemLabel(d)}</td>
                        <td className={`${TABLE.td} ${d.stalenessCategory === "stale_gt_7d" ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}`} title={formatDateTime(d.lastSeenAt)}>{formatRelative(d.lastSeenAt)}</td>
                        <td className={`${TABLE.td} text-muted-foreground`} title={d.lastSyncAt ? formatDateTime(d.lastSyncAt) : undefined}>{d.lastSyncAt ? formatRelative(d.lastSyncAt) : "Jamais"}</td>
                        <td className={TABLE.td}><ToneBadge tone={status.tone}>{status.label}</ToneBadge></td>
                        <td className={TABLE.tdRight}>
                          <Button asChild variant="outline" size="sm" className="text-xs h-7 px-2.5">
                            <Link href={`/admin/tenants/${d.tenantId}`} aria-label={`Ouvrir la fiche de ${d.tenantName}`}>
                              Fiche
                              <ArrowRight className="h-3 w-3" aria-hidden="true" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                  {rows.length === 0 && (
                    <EmptyRow colSpan={7}>
                      {devices.length === 0 ? "Aucun poste relié pour le moment. Un poste apparaît ici dès sa première synchronisation." : "Aucun poste ne correspond à ces critères."}
                    </EmptyRow>
                  )}
                </tbody>
              </table>
            </div>
          </div>
          {rows.length > 0 && pager}
        </div>
      )}

      {tab === "runs" && (
        <div className="space-y-4">
          <p role="status" className="text-xs text-muted-foreground flex items-center gap-2">
            <span className={`h-2 w-2 rounded-full ${live === "on" ? "bg-accent" : "bg-muted-foreground/60"}`} aria-hidden="true" />
            {live === "on"
              ? "En direct : une nouvelle synchronisation apparaît ici sans recharger la page."
              : live === "connecting"
                ? "Connexion au suivi en direct…"
                : "Suivi en direct indisponible : utilisez « Actualiser »."}
          </p>
          <div className={TABLE.wrap}>
            <div className={TABLE.scroll}>
              <table className={TABLE.table}>
                <thead>
                  <tr className={TABLE.head}>
                    <th className={TABLE.th}>Date</th>
                    <th className={TABLE.th}>Entreprise</th>
                    <th className={TABLE.th}>Poste</th>
                    <th className={TABLE.thRight}>Envoyés</th>
                    <th className={TABLE.thRight}>Reçus</th>
                    <th className={TABLE.thRight}>Durée</th>
                    <th className={TABLE.th}>Résultat</th>
                    <th className={TABLE.thRight}>Actions</th>
                  </tr>
                </thead>
                <tbody className={TABLE.body}>
                  {runRows.map((r) => (
                    <tr key={r.id} className={TABLE.row}>
                      <td className={`${TABLE.td} text-muted-foreground tabular-nums whitespace-nowrap`}>{formatDateTime(r.createdAt)}</td>
                      <td className={TABLE.td}>
                        <Link href={`/admin/tenants/${r.tenantId}`} className="text-foreground hover:text-primary hover:underline">{r.tenantName}</Link>
                      </td>
                      <td className={`${TABLE.td} text-muted-foreground`}>{runDevice(r)}</td>
                      <td className={TABLE.tdRight}>{formatNumber(r.pushed)}</td>
                      <td className={TABLE.tdRight}>{formatNumber(r.pulled)}</td>
                      <td className={`${TABLE.tdRight} ${r.durationMs > 5000 ? "text-destructive" : r.durationMs > 2000 ? "text-amber-700 dark:text-amber-400" : ""}`}>{formatDuration(r.durationMs)}</td>
                      <td className={TABLE.td}><ToneBadge tone={r.errorCount > 0 ? "danger" : "success"}>{r.errorCount > 0 ? plural(r.errorCount, "erreur") : "Réussie"}</ToneBadge></td>
                      <td className={TABLE.tdRight}>
                        {r.errorCount > 0 ? (
                          <Button size="sm" variant="outline" className="text-xs h-7 px-2.5" aria-label={`Détail des erreurs du ${formatDateTime(r.createdAt)}`} onClick={() => showDetail(r)}>Détail</Button>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {runs.length === 0 && <EmptyRow colSpan={8}>Aucune synchronisation enregistrée.</EmptyRow>}
                </tbody>
              </table>
            </div>
          </div>
          {runs.length > 0 && runPager}
          {runs.length >= RUNS_SHOWN && <p className="text-xs text-muted-foreground">Les {RUNS_SHOWN} plus récentes sont affichées.</p>}
        </div>
      )}

      {tab === "errors" && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Synchronisations en échec des 7 derniers jours{errors.length >= RUNS_SHOWN ? ` (les ${RUNS_SHOWN} plus récentes)` : ""}. Le poste recommence seul au cycle suivant.
          </p>
          {errors.length === 0 ? (
            <div className="rounded-2xl border border-border bg-card py-12 px-4 text-center text-xs text-muted-foreground">
              <CheckCircle2 className="h-7 w-7 mx-auto mb-2 text-accent" aria-hidden="true" />
              Aucune synchronisation en échec sur les 7 derniers jours.
            </div>
          ) : (
            <ul className={`${TABLE.wrap} divide-y divide-border/60`}>
              {errors.map((r) => (
                <li key={r.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                  <div className="space-y-1 min-w-0">
                    <p>
                      <Link href={`/admin/tenants/${r.tenantId}`} className="font-semibold text-sm text-foreground hover:text-primary hover:underline">{r.tenantName}</Link>
                      <span className="text-muted-foreground"> · {runDevice(r)} · {formatDateTime(r.createdAt)}</span>
                    </p>
                    <p className="text-destructive break-words line-clamp-2">{r.errors.length > 0 ? errorText(r.errors[0]) : "Le poste n'a pas transmis le détail de l'erreur."}</p>
                    {r.errorCount > 1 && <p className="text-muted-foreground">et {plural(r.errorCount - 1, "autre erreur", "autres erreurs")}</p>}
                  </div>
                  <Button size="sm" variant="outline" className="text-xs shrink-0" aria-label={`Détail des erreurs de ${r.tenantName} du ${formatDateTime(r.createdAt)}`} onClick={() => showDetail(r)}>Détail</Button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {selected && (
        <SidePanel
          open={isDetailOpen}
          onOpenChange={setIsDetailOpen}
          icon={AlertTriangle}
          tone="danger"
          title={plural(selected.errorCount, "erreur de synchronisation", "erreurs de synchronisation")}
          description={`${selected.tenantName}, ${runDevice(selected)}, ${formatDateTime(selected.createdAt)}`}
        >
          <dl className="grid grid-cols-2 gap-4 text-xs">
            <div><dt className="text-muted-foreground">Système et version</dt><dd className="text-foreground">{systemLabel(selected)}</dd></div>
            <div><dt className="text-muted-foreground">Durée</dt><dd className="text-foreground">{formatDuration(selected.durationMs)}</dd></div>
            <div><dt className="text-muted-foreground">Envoyés</dt><dd className="text-foreground">{formatNumber(selected.pushed)}</dd></div>
            <div><dt className="text-muted-foreground">Reçus</dt><dd className="text-foreground">{formatNumber(selected.pulled)}</dd></div>
          </dl>
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-foreground">Messages envoyés par le poste</h3>
            {selected.errors.length === 0 ? (
              <p className="text-xs text-muted-foreground">Le poste n&apos;a pas transmis le détail.</p>
            ) : (
              <ol className="space-y-2">
                {selected.errors.map((e, i) => (
                  <li key={i} className="p-3 rounded-xl bg-destructive/5 border border-destructive/20 text-xs text-foreground break-words">{errorText(e)}</li>
                ))}
              </ol>
            )}
            {selected.errorCount > selected.errors.length && selected.errors.length > 0 && (
              <p className="text-xs text-muted-foreground">Le poste transmet les {selected.errors.length} premiers messages seulement.</p>
            )}
          </div>
        </SidePanel>
      )}
    </div>
  );
}
