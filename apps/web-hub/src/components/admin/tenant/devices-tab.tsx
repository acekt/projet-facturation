"use client";

import { useState } from "react";
import { Check, CircleAlert, CloudAlert, MonitorSmartphone, RefreshCw, Unplug } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { DetailsNote } from "@workspace/ui/components/details";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { LeadCell } from "@workspace/ui/components/list-row";
import { CardEmpty } from "@workspace/ui/components/section-card";
import { StatusPill } from "@workspace/ui/components/status-badge";
import { capitalize } from "@workspace/ui/lib/french";
import { DEVICE_LOOK, DeviceStatusPill } from "@/components/admin/state-pills";
import { formatDateTime, formatDuration, formatNumber, formatRelative, plural } from "@/lib/format";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { deviceName, deviceSystem, quotaLevel, quotaUsage } from "@/lib/tenant-file";
import { ReleaseDeviceDialog } from "./release-device-dialog";
import { TabSection } from "./tab-section";

export function DevicesTab({ tenantId, devices, runs, max, now }: {
  tenantId: string;
  devices: Tenant360Data["devices"];
  runs: Tenant360Data["recentSyncRuns"];
  max: number | null;
  /** Heure du serveur : « il y a 3 min » s'écrit de la même façon des deux côtés. */
  now: number;
}) {
  const [released, setReleased] = useState<{ deviceId: string; label: string } | null>(null);
  const [isReleaseOpen, setIsReleaseOpen] = useState(false);
  const names = new Map(devices.map((d) => [d.deviceId, deviceName(d)]));
  const level = quotaLevel(devices.length, max);

  return (
    <div className="space-y-7 pt-1 pb-1.5">
      {devices.length === 0 ? (
        <div className="px-3.5">
          <CardEmpty icon={<IconBubble icon={MonitorSmartphone} tone="violet" />}>
            Aucun poste relié pour le moment. Un poste prend sa place à sa première synchronisation.
          </CardEmpty>
        </div>
      ) : (
        <div>
          {level !== "free" && (
            <div className="px-3.5 pb-2.5">
              <DetailsNote icon={CircleAlert} tone={level === "over" ? "corail" : "ambre"}>
                {quotaUsage(devices.length, max)} postes&nbsp;: un nouveau poste ne pourra pas se synchroniser. Libérez-en un, ou choisissez une formule plus grande.
              </DetailsNote>
            </div>
          )}
          <DataTable variant="list" aria-label="Postes de l'entreprise">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Poste</DataTableHeaderCell>
                <DataTableHeaderCell className="@max-[619px]/tableau:hidden">Dernier signal</DataTableHeaderCell>
                <DataTableHeaderCell className="@max-[759px]/tableau:hidden">Synchronisé</DataTableHeaderCell>
                <DataTableHeaderCell className="@max-[519px]/tableau:hidden">État</DataTableHeaderCell>
                <DataTableHeaderCell><span className="sr-only">Libérer le poste</span></DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {devices.map((d) => {
                const name = deviceName(d);
                const look = DEVICE_LOOK[d.lastStatus] ?? DEVICE_LOOK.pending;
                return (
                  <DataTableRow key={d.deviceId}>
                    <LeadCell
                      media={<IconBubble icon={look.icon} tone={look.tone} className="size-[38px]" />}
                      title={name}
                      titleText={name}
                      subtitle={
                        <>
                          <span className="@max-[519px]/tableau:hidden">{deviceSystem(d)}</span>
                          <span className="flex items-center gap-2 pt-1 @min-[520px]/tableau:hidden">
                            <DeviceStatusPill status={d.lastStatus} />
                            {capitalize(formatRelative(d.lastSeenAt, now))}
                          </span>
                        </>
                      }
                    />
                    <DateCell title={formatDateTime(d.lastSeenAt)} className="@max-[619px]/tableau:hidden">{capitalize(formatRelative(d.lastSeenAt, now))}</DateCell>
                    <DateCell title={d.lastSyncAt ? formatDateTime(d.lastSyncAt) : undefined} className="@max-[759px]/tableau:hidden">
                      {capitalize(formatRelative(d.lastSyncAt, now))}
                    </DateCell>
                    <DataTableCell className="@max-[519px]/tableau:hidden"><DeviceStatusPill status={d.lastStatus} /></DataTableCell>
                    <DataTableCell align="right" className="w-px pl-0 whitespace-nowrap">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-muted-foreground"
                        aria-label={`Libérer le poste ${name}`}
                        title="Libérer le poste"
                        onClick={() => {
                          setReleased({ deviceId: d.deviceId, label: name });
                          setIsReleaseOpen(true);
                        }}
                      >
                        <Unplug aria-hidden="true" />
                        <span className="@max-[519px]/tableau:hidden">Libérer</span>
                      </Button>
                    </DataTableCell>
                  </DataTableRow>
                );
              })}
            </DataTableBody>
          </DataTable>
        </div>
      )}

      <TabSection title="Dernières synchronisations">
        {runs.length === 0 ? (
          <div className="px-3.5">
            <CardEmpty icon={<IconBubble icon={RefreshCw} />}>Aucune synchronisation enregistrée.</CardEmpty>
          </div>
        ) : (
          <DataTable variant="list" aria-label="Dernières synchronisations" className="[--ligne:52px]">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Poste</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className="@max-[559px]/tableau:hidden">Envoyés</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className="@max-[559px]/tableau:hidden">Reçus</DataTableHeaderCell>
                <DataTableHeaderCell align="right" className="@max-[659px]/tableau:hidden">Durée</DataTableHeaderCell>
                <DataTableHeaderCell>Résultat</DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody>
              {runs.map((run) => (
                <DataTableRow key={run.id}>
                  <LeadCell title={names.get(run.deviceId) ?? "Poste libéré"} subtitle={formatDateTime(run.createdAt)} />
                  <DataTableCell align="right" className="tabular-nums @max-[559px]/tableau:hidden">{formatNumber(run.pushed)}</DataTableCell>
                  <DataTableCell align="right" className="tabular-nums @max-[559px]/tableau:hidden">{formatNumber(run.pulled)}</DataTableCell>
                  <DataTableCell align="right" className="whitespace-nowrap tabular-nums @max-[659px]/tableau:hidden">{formatDuration(run.durationMs)}</DataTableCell>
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
      </TabSection>

      <ReleaseDeviceDialog tenantId={tenantId} device={released} open={isReleaseOpen} onOpenChange={setIsReleaseOpen} />
    </div>
  );
}
