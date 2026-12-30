"use client";

import { useMemo, useState } from "react";
import { CloudAlert, MonitorSmartphone, RefreshCw } from "lucide-react";
import { CountedTabsList } from "@workspace/ui/components/counted-tabs";
import { PageHeader } from "@workspace/ui/components/page-header";
import { Tabs, TabsContent } from "@workspace/ui/components/tabs";
import { DeviceList, visibleDevices, type DeviceListState } from "@/components/admin/fleet/device-list";
import { FailureList, RunList, SyncFigures } from "@/components/admin/fleet/run-list";
import { RunPanel } from "@/components/admin/fleet/run-panel";
import { HubPage } from "@/components/admin/hub-page";
import { ExportButton, RefreshButton } from "@/components/admin/list-controls";
import { downloadCsv, formatDateTime, formatNumber, plural } from "@/lib/format";
import type { DetailedSyncFleetData, SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { DEVICE_STATUS, STALENESS } from "@/lib/labels";
import { DEVICE_FILTERS, mergeRuns, type DeviceFilter } from "@/lib/sync-runs";
import { deviceName } from "@/lib/tenant-file";
import { useLiveRuns } from "@/lib/use-live-runs";
import { useUrlAction } from "@/lib/use-url-action";

type Tab = "devices" | "runs" | "errors";

/** « 36 postes sur 38 vus en 24 heures. 2 sans nouvelle depuis plus de 7 jours. » */
function situation({ totalDevices, activeLast24h, stale7d }: DetailedSyncFleetData["summary"]): string {
  if (totalDevices === 0) return "Un poste apparaît ici dès sa première synchronisation.";
  const seen = activeLast24h === totalDevices
    ? totalDevices === 1 ? "Le seul poste relié a donné signe de vie en 24 heures." : `Les ${formatNumber(totalDevices)} postes ont donné signe de vie en 24 heures.`
    : `${plural(activeLast24h, "poste")} sur ${formatNumber(totalDevices)} ${activeLast24h > 1 ? "vus" : "vu"} en 24 heures.`;
  return stale7d > 0 ? `${seen} ${formatNumber(stale7d)} sans nouvelle depuis plus de 7 jours.` : seen;
}

export function SyncFleetView({ initialData, now }: { initialData: DetailedSyncFleetData; /** Heure du serveur au moment de la lecture. */ now: number }) {
  const { summary, devices, recentRuns, recentErrors } = initialData;
  const { incoming, live } = useLiveRuns(devices);
  const [tab, setTab] = useState<Tab>("devices");
  const [list, setList] = useState<DeviceListState>({ filter: "all", search: "", sort: "recent" });
  const [opened, setOpened] = useState<SyncRunDetail | null>(null);
  const [isRunOpen, setIsRunOpen] = useState(false);
  useUrlAction("tab", (value) => setTab(value === "errors" ? "errors" : value === "runs" ? "runs" : "devices"));
  useUrlAction("status", (value) => {
    if (!(DEVICE_FILTERS as readonly string[]).includes(value)) return;
    setTab("devices");
    setList((prev) => ({ ...prev, filter: value as DeviceFilter, search: "" }));
  });

  const rows = visibleDevices(devices, list);
  const runs = useMemo(() => mergeRuns(incoming, recentRuns), [incoming, recentRuns]);
  const errors = useMemo(() => mergeRuns(incoming.filter((r) => r.errorCount > 0), recentErrors), [incoming, recentErrors]);
  const names = useMemo(() => new Map(devices.map((d) => [`${d.tenantId}:${d.deviceId}`, deviceName(d)])), [devices]);
  const deviceOf = (run: SyncRunDetail) => names.get(`${run.tenantId}:${run.deviceId}`) ?? deviceName({ deviceName: null, deviceId: run.deviceId });
  const openRun = (run: SyncRunDetail) => {
    setOpened(run);
    setIsRunOpen(true);
  };

  const exportCsv = () =>
    downloadCsv(
      "postes",
      ["Poste", "Entreprise", "Système", "Version", "État", "Activité", "Vu pour la dernière fois", "Dernière synchronisation", "Identifiant du poste"],
      rows.map((d) => [
        deviceName(d), d.tenantName, d.os ?? "", d.appVersion ?? "", (DEVICE_STATUS[d.lastStatus] ?? DEVICE_STATUS.pending).label,
        STALENESS[d.stalenessCategory], formatDateTime(d.lastSeenAt), d.lastSyncAt ? formatDateTime(d.lastSyncAt) : "Jamais", d.deviceId,
      ]),
    );

  return (
    <HubPage>
      <PageHeader
        illustration="outils"
        title="Postes et synchronisation"
        description={situation(summary)}
        actions={
          <>
            <RefreshButton />
            {tab === "devices" && <ExportButton onClick={exportCsv} disabled={rows.length === 0} />}
          </>
        }
      />
      <Tabs value={tab} onValueChange={(next) => setTab(next as Tab)} className="gap-4">
        <CountedTabsList
          label="Postes et synchronisation"
          tabs={[
            { value: "devices", label: "Postes", icon: MonitorSmartphone, tone: "violet", count: devices.length },
            { value: "runs", label: "Synchronisations", icon: RefreshCw, tone: "royal" },
            { value: "errors", label: "Échecs", icon: CloudAlert, tone: "corail", count: errors.length },
          ]}
        />
        <TabsContent value="devices">
          <DeviceList devices={devices} rows={rows} state={list} onChange={(next) => setList((prev) => ({ ...prev, ...next }))} now={now} />
        </TabsContent>
        <TabsContent value="runs" className="space-y-5">
          <SyncFigures summary={summary} />
          <RunList runs={runs} deviceOf={deviceOf} onOpen={openRun} live={live} />
        </TabsContent>
        <TabsContent value="errors"><FailureList runs={errors} deviceOf={deviceOf} onOpen={openRun} /></TabsContent>
      </Tabs>
      <RunPanel run={opened} device={opened ? deviceOf(opened) : ""} open={isRunOpen} onOpenChange={setIsRunOpen} />
    </HubPage>
  );
}
