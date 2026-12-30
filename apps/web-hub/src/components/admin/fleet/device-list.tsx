"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Clock3, CloudAlert, Monitor, MonitorSmartphone, Moon } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { DetailsNote } from "@workspace/ui/components/details";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { capitalize } from "@workspace/ui/lib/french";
import { cn } from "@workspace/ui/lib/utils";
import { ListPanel, SortSelect, usePagedRows } from "@/components/admin/list-controls";
import { DEVICE_LOOK, DeviceStatusPill } from "@/components/admin/state-pills";
import { formatDateTime, formatRelative } from "@/lib/format";
import type { SyncDeviceDetail } from "@/lib/kpi/fleetQueries";
import { matchesSearch } from "@/lib/search";
import { matchesDeviceFilter, type DeviceFilter } from "@/lib/sync-runs";
import { deviceName, deviceSystem } from "@/lib/tenant-file";

export type DeviceSort = "recent" | "silent" | "tenant";
const SORTS: ReadonlyArray<{ value: DeviceSort; label: string }> = [
  { value: "recent", label: "Signal le plus récent" },
  { value: "silent", label: "Silence le plus long" },
  { value: "tenant", label: "Entreprise (A-Z)" },
];
const COMPARE: Record<DeviceSort, (a: SyncDeviceDetail, b: SyncDeviceDetail) => number> = {
  recent: (a, b) => b.lastSeenAt.localeCompare(a.lastSeenAt),
  silent: (a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt),
  tenant: (a, b) => a.tenantName.localeCompare(b.tenantName, "fr") || deviceName(a).localeCompare(deviceName(b), "fr"),
};

export interface DeviceListState {
  filter: DeviceFilter;
  search: string;
  sort: DeviceSort;
}

/** Postes montrés pour ces réglages : la liste et l'export disent la même chose. */
export const visibleDevices = (devices: readonly SyncDeviceDetail[], { filter, search, sort }: DeviceListState): SyncDeviceDetail[] =>
  devices
    .filter((d) => matchesDeviceFilter(d, filter) && matchesSearch([deviceName(d), d.tenantName, d.os, d.appVersion, d.deviceId], search))
    .sort(COMPARE[sort]);

const COLUMN = {
  seen: "hidden @min-[600px]/liste:table-cell",
  synced: "hidden @min-[780px]/liste:table-cell",
  system: "hidden @min-[960px]/liste:table-cell",
};

export function DeviceList({ devices, rows, state, onChange, now }: {
  devices: SyncDeviceDetail[];
  rows: SyncDeviceDetail[];
  state: DeviceListState;
  onChange: (next: Partial<DeviceListState>) => void;
  /** Heure du serveur : « il y a 3 min » s'écrit de la même façon des deux côtés. */
  now: number;
}) {
  const { filter, search, sort } = state;
  const { pageRows, pager } = usePagedRows(rows, `${filter}|${sort}|${search}`, ["poste", "postes"]);
  const counts = useMemo(() => {
    const count = (f: DeviceFilter) => devices.filter((d) => matchesDeviceFilter(d, f)).length;
    return { day: count("active_24h"), week: count("moderate_7d"), stale: count("stale_gt_7d"), error: count("error") };
  }, [devices]);

  return (
    <div className="space-y-5">
      <FilterCards
        longLabels
        label="Dernier signal des postes"
        value={filter}
        onValueChange={(value) => onChange({ filter: value as DeviceFilter })}
        options={[
          { value: "all", label: "Tous", count: devices.length, icon: MonitorSmartphone, tone: "nuit" },
          { value: "active_24h", label: "Moins de 24 h", count: counts.day, icon: Monitor, tone: "turquoise" },
          { value: "moderate_7d", label: "1 à 7 jours", count: counts.week, icon: Clock3, tone: "royal" },
          { value: "stale_gt_7d", label: "Plus de 7 jours", count: counts.stale, icon: Moon, tone: "ambre" },
          { value: "error", label: "En erreur", count: counts.error, icon: CloudAlert, tone: "corail" },
        ]}
      />
      <ListPanel
        label="Liste des postes"
        toolbar={
          devices.length > 0 && (
            <>
              <SearchBar value={search} onChange={(value) => onChange({ search: value })} placeholder="Poste, entreprise ou version" className="flex-1" />
              <SortSelect value={sort} onChange={(value) => onChange({ sort: value })} options={SORTS} />
            </>
          )
        }
        pager={rows.length > 0 && pager}
      >
        {rows.length === 0 ? (
          devices.length === 0 ? (
            <EmptyState
              icon={MonitorSmartphone}
              illustration="outils"
              title="Aucun poste relié"
              description="Un poste apparaît ici dès sa première synchronisation. L'entreprise doit d'abord être ajoutée au Hub."
            />
          ) : (
            <EmptyState
              icon={MonitorSmartphone}
              title="Aucun poste ne correspond"
              description="Aucun ne répond à la fois à la recherche et au filtre choisi."
              actionLabel="Tout afficher"
              onAction={() => onChange({ filter: "all", search: "" })}
            />
          )
        ) : (
          <>
          {filter === "stale_gt_7d" && (
            <div className="px-4 pb-2.5">
              <DetailsNote icon={Moon} tone="ambre">Tant qu&apos;un poste ne se synchronise pas, ses dernières factures n&apos;existent que sur son ordinateur.</DetailsNote>
            </div>
          )}
          <DataTable variant="list" aria-label="Postes">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Poste</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.system}>Système et version</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.seen}>Dernier signal</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.synced}>Synchronisé</DataTableHeaderCell>
                <DataTableHeaderCell>État</DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {pageRows.map((d) => {
                const look = DEVICE_LOOK[d.lastStatus] ?? DEVICE_LOOK.pending;
                const name = deviceName(d);
                return (
                  <DataTableRow key={`${d.tenantId}:${d.deviceId}`}>
                    <LeadCell
                      media={<IconBubble icon={look.icon} tone={look.tone} className="size-[38px]" />}
                      title={name}
                      titleText={`${name}, identifiant ${d.deviceId}`}
                      subtitle={d.tenantName}
                      link={<Link href={`/admin/tenants/${d.tenantId}?tab=fleet`} prefetch={false} />}
                    />
                    <DataTableCell className={cn(COLUMN.system, "font-normal whitespace-nowrap text-muted-foreground")}>{deviceSystem(d)}</DataTableCell>
                    <DateCell title={formatDateTime(d.lastSeenAt)} className={cn(COLUMN.seen, d.stalenessCategory === "stale_gt_7d" && "font-medium text-ambre-ink")}>
                      {capitalize(formatRelative(d.lastSeenAt, now))}
                    </DateCell>
                    <DateCell title={d.lastSyncAt ? formatDateTime(d.lastSyncAt) : undefined} className={COLUMN.synced}>{capitalize(formatRelative(d.lastSyncAt, now))}</DateCell>
                    <DataTableCell><DeviceStatusPill status={d.lastStatus} /></DataTableCell>
                  </DataTableRow>
                );
              })}
            </DataTableBody>
          </DataTable>
          </>
        )}
      </ListPanel>
    </div>
  );
}
