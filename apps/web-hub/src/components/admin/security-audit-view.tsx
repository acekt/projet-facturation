"use client";

import { useMemo, useState } from "react";
import { ScrollText } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow } from "@workspace/ui/components/data-table";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { IconBubble, InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { cn } from "@workspace/ui/lib/utils";
import { AuditPanel, auditActor } from "@/components/admin/audit/audit-panel";
import { HubPage } from "@/components/admin/hub-page";
import { ExportButton, FilterSelect, ListPanel, RefreshButton, usePagedRows } from "@/components/admin/list-controls";
import { auditLook } from "@/lib/audit-look";
import { downloadCsv, formatDate, formatDateTime, formatNumber, formatTime, plural } from "@/lib/format";
import type { HubAuditItem, SecurityAuditOverviewData } from "@/lib/kpi/securityQueries";
import { AUDIT_CATEGORY_LABELS, auditAction, type AuditCategory } from "@/lib/labels";
import { matchesSearch } from "@/lib/search";
import { useUrlAction } from "@/lib/use-url-action";

const CATEGORIES = Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[];
type Filter = AuditCategory | "all";

const COLUMN = {
  tenant: "hidden @min-[680px]/liste:table-cell",
  actor: "hidden @min-[920px]/liste:table-cell",
};

export function SecurityAuditView({ initialData }: { initialData: SecurityAuditOverviewData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, logs } = initialData;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<Filter>("all");
  const [opened, setOpened] = useState<HubAuditItem | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  useUrlAction("filter", (value) => {
    if ((CATEGORIES as string[]).includes(value)) setCategory(value as AuditCategory);
  });

  const items = useMemo(() => logs.map((l) => ({ ...l, ...auditAction(l.action) })), [logs]);
  const rows = items.filter((l) => (category === "all" || l.category === category) && matchesSearch([l.actorEmail, l.label, l.reason, l.tenantName, l.targetId], search));
  const { pageRows, pager } = usePagedRows(rows, `${category}|${search}`, ["action", "actions"]);
  const isPartial = summary.totalLogs > logs.length;

  const exportCsv = () =>
    downloadCsv(
      "journal-audit",
      ["Date", "Action", "Catégorie", "Super-administrateur", "Entreprise", "Motif", "Adresse IP", "Navigateur", "Code de l'action", "Cible", "Identifiant"],
      rows.map((l) => [formatDateTime(l.createdAt), l.label, AUDIT_CATEGORY_LABELS[l.category], auditActor(l), l.tenantName ?? "", l.reason ?? "", l.ipAddress ?? "", l.userAgent ?? "", l.action, l.targetId ?? "", l.id]),
    );

  return (
    <HubPage>
      <PageHeader
        illustration="loupe"
        title="Journal d'audit"
        description={
          summary.totalLogs === 0
            ? "Ce que font les super-administrateurs, avec le motif et la date."
            : `${plural(summary.totalLogs, "action enregistrée", "actions enregistrées")}, ${plural(summary.uniqueActorsCount, "compte")}. Aucune ne peut être modifiée ni supprimée depuis le Hub.`
        }
        actions={
          <>
            <RefreshButton />
            <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
          </>
        }
      />
      <ListPanel
        label="Actions enregistrées"
        toolbar={
          logs.length > 0 && (
            <>
              <SearchBar value={search} onChange={setSearch} placeholder="Compte, action, motif ou entreprise" className="flex-1" />
              <FilterSelect<Filter>
                label="Famille d'actions"
                value={category}
                onChange={setCategory}
                options={[
                  { value: "all", label: "Toutes les actions" },
                  ...CATEGORIES.map((value) => ({ value, label: `${AUDIT_CATEGORY_LABELS[value]} (${formatNumber(items.filter((l) => l.category === value).length)})` })),
                ]}
              />
            </>
          )
        }
        pager={rows.length > 0 && pager}
      >
        {rows.length === 0 ? (
          logs.length === 0 ? (
            <EmptyState icon={ScrollText} illustration="loupe" title="Aucune action enregistrée" description="Suspendre une entreprise, prolonger une licence, ouvrir un accès support : chaque action s'inscrira ici, avec son motif." />
          ) : (
            <EmptyState
              icon={ScrollText}
              title="Aucune action ne correspond"
              description="Aucune ne répond à la fois à la recherche et à la famille choisie."
              actionLabel="Tout afficher"
              onAction={() => {
                setSearch("");
                setCategory("all");
              }}
            />
          )
        ) : (
          <DataTable variant="list" aria-label="Actions enregistrées">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Action</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.tenant}>Entreprise</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.actor}>Super-administrateur</DataTableHeaderCell>
                <DataTableHeaderCell align="right">Date</DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {pageRows.map((l) => (
                <DataTableRow key={l.id}>
                  <LeadCell
                    media={<IconBubble {...auditLook(l.action)} className="size-[38px]" />}
                    title={l.label}
                    titleText={l.reason || undefined}
                    subtitle={l.reason || "Sans motif"}
                    onOpen={() => {
                      setOpened(l);
                      setIsOpen(true);
                    }}
                  />
                  <DataTableCell className={cn(COLUMN.tenant, "max-w-[220px] truncate", !l.tenantName && "font-normal text-muted-foreground")} title={l.tenantName ?? undefined}>
                    {l.tenantName || (l.tenantId ? "Entreprise supprimée" : "Aucune")}
                  </DataTableCell>
                  <DataTableCell className={cn(COLUMN.actor, "font-normal")}>
                    <span className="flex max-w-[260px] items-center gap-2.5">
                      <InitialsAvatar name={auditActor(l)} className="size-8 rounded-[10px] text-xs" />
                      <span className="min-w-0 truncate" title={auditActor(l)}>{auditActor(l)}</span>
                    </span>
                  </DataTableCell>
                  <DataTableCell align="right" className="font-normal whitespace-nowrap tabular-nums">
                    <span className="block">{formatDate(l.createdAt)}</span>
                    <span className="block text-[13.5px] text-muted-foreground">{formatTime(l.createdAt)}</span>
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>
      {isPartial && (
        <p className="px-1 text-sm text-pretty text-muted-foreground">
          {`Les compteurs, la recherche et l'export portent sur les ${formatNumber(logs.length)} actions les plus récentes.`}
        </p>
      )}
      <AuditPanel log={opened} open={isOpen} onOpenChange={setIsOpen} />
    </HubPage>
  );
}
