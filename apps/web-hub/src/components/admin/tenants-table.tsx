"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Ban, Building2, CalendarClock, CalendarPlus, Check, CircleCheck, Hourglass, MoreHorizontal, Plus, SquareArrowOutUpRight } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import {
  ActionsCell, DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow,
} from "@workspace/ui/components/data-table";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { cn } from "@workspace/ui/lib/utils";
import { CreateTenantPanel, type TenantPlanOption } from "@/components/admin/create-tenant-panel";
import { ExtendLicenceDialog, type LicenceToExtend } from "@/components/admin/extend-licence-dialog";
import { HubPage } from "@/components/admin/hub-page";
import { ExportButton, ListPanel, RefreshButton, SortSelect, usePagedRows } from "@/components/admin/list-controls";
import { TenantStatePill } from "@/components/admin/state-pills";
import { TenantStatusDialog } from "@/components/admin/tenant-status-dialog";
import { downloadCsv, formatDate, formatNumber, formatPlanPrice, plural } from "@/lib/format";
import { isToRenew, type TenantState } from "@/lib/kpi/rules";
import type { TenantListItem } from "@/lib/kpi/tenant360";
import { deadlineText, TENANT_STATE } from "@/lib/labels";
import { matchesSearch } from "@/lib/search";
import { useUrlAction } from "@/lib/use-url-action";

/** Filtre des cartes. « Échues » réunit la période de grâce et l'expiration : la même action les règle. */
type Filter = "all" | "active" | "trial" | "late" | "suspended";
const FILTER_OF: Record<TenantState, Filter> = { active: "active", trial: "trial", grace: "late", expired: "late", suspended: "suspended" };

type Sort = "recent" | "name" | "deadline";
const SORTS: ReadonlyArray<{ value: Sort; label: string }> = [
  { value: "recent", label: "Plus récentes d'abord" },
  { value: "name", label: "Alphabétique (A-Z)" },
  { value: "deadline", label: "Échéance la plus proche" },
];
const COMPARE: Record<Sort, (a: TenantListItem, b: TenantListItem) => number> = {
  // Ordre reçu du serveur : les plus récentes d'abord.
  recent: () => 0,
  name: (a, b) => a.name.localeCompare(b.name, "fr"),
  // Une entreprise sans échéance n'attend rien : elle passe après les autres.
  deadline: (a, b) => (a.licence.daysLeft ?? Infinity) - (b.licence.daysLeft ?? Infinity) || a.name.localeCompare(b.name, "fr"),
};

/** « 3 sur 5 », en rouge au-delà de la formule. */
function Quota({ used, max }: { used: number; max: number | null }) {
  return (
    <span className={cn("tabular-nums", max !== null && used > max ? "font-semibold text-corail-ink" : "text-foreground")}>
      {formatNumber(used)}
      {max !== null && <span className="font-normal text-muted-foreground"> sur {formatNumber(max)}</span>}
    </span>
  );
}

function TenantMenu({ tenant, onExtend, onToggle }: { tenant: TenantListItem; onExtend: () => void; onToggle: () => void }) {
  // L'action part après la fermeture du menu, sinon le tiroir ouvert perd le focus.
  const after = (action: () => void) => () => setTimeout(action, 0);
  const suspended = tenant.status === "suspended";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon-sm" className="text-muted-foreground">
          <MoreHorizontal />
          <span className="sr-only">Actions de l&apos;entreprise {tenant.name}</span>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuItem asChild>
          <Link href={`/admin/tenants/${tenant.id}`} prefetch={false}><SquareArrowOutUpRight /> Ouvrir la fiche</Link>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={after(onExtend)}><CalendarPlus /> Prolonger la licence</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant={suspended ? "default" : "destructive"} onClick={after(onToggle)}>
          {suspended ? <><CircleCheck /> Réactiver</> : <><Ban /> Suspendre</>}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Colonnes montrées selon la largeur de la liste ; sur un téléphone, l'état et l'échéance passent sous le nom. */
const COLUMN = {
  state: "hidden @min-[520px]/liste:table-cell",
  deadline: "hidden @min-[640px]/liste:table-cell",
  plan: "hidden @min-[820px]/liste:table-cell",
  quotas: "hidden @min-[1000px]/liste:table-cell",
  menu: "@max-[519px]/liste:hidden",
};

export function TenantsTable({ initialTenants, plans = [] }: { initialTenants: TenantListItem[]; plans?: TenantPlanOption[] }) {
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("recent");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toggled, setToggled] = useState<TenantListItem | null>(null);
  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [extended, setExtended] = useState<LicenceToExtend | null>(null);
  const [isExtendOpen, setIsExtendOpen] = useState(false);

  useUrlAction("new", () => setIsCreateOpen(true));
  useUrlAction("state", (value) => {
    if (value in FILTER_OF) setFilter(FILTER_OF[value as TenantState]);
  });

  const counts = useMemo(() => {
    const c: Record<Filter, number> = { all: initialTenants.length, active: 0, trial: 0, late: 0, suspended: 0 };
    for (const t of initialTenants) c[FILTER_OF[t.licence.state]] += 1;
    return c;
  }, [initialTenants]);
  const toRenew = initialTenants.filter((t) => isToRenew(t.licence)).length;

  const rows = initialTenants
    .filter((t) => (filter === "all" || FILTER_OF[t.licence.state] === filter) && matchesSearch([t.name, t.country, t.planName, t.id], search))
    .sort(COMPARE[sort]);
  const { pageRows, pager } = usePagedRows(rows, `${filter}|${sort}|${search}`, ["entreprise", "entreprises"]);

  const exportCsv = () =>
    downloadCsv(
      "entreprises",
      ["Identifiant", "Entreprise", "État", "Échéance", "Formule", "Prix FCFA", "Pays", "Postes", "Utilisateurs actifs", "Inscrite le"],
      rows.map((t) => [
        t.id, t.name, TENANT_STATE[t.licence.state].label, t.licence.deadline ? formatDate(t.licence.deadline) : "",
        t.planName ?? "Sans formule", t.priceXaf, t.country ?? "", t.devicesCount, t.usersCount, formatDate(t.createdAt),
      ]),
    );

  return (
    <HubPage>
      <PageHeader
        illustration="boutique"
        title="Entreprises"
        description={
          initialTenants.length === 0
            ? "Chaque entreprise cliente a son espace, ses postes et sa formule."
            : toRenew > 0
              ? `${plural(toRenew, "licence échue ou à prolonger", "licences échues ou à prolonger")} dans les 30 jours.`
              : "Aucune licence à prolonger dans les 30 jours."
        }
        actions={
          <>
            <RefreshButton />
            <ExportButton besidePrimary onClick={exportCsv} disabled={rows.length === 0} />
            <Button onClick={() => setIsCreateOpen(true)}>
              <Plus aria-hidden="true" />
              Ajouter une entreprise
            </Button>
          </>
        }
      />

      <FilterCards
        longLabels
        label="État des entreprises"
        value={filter}
        onValueChange={(value) => setFilter(value as Filter)}
        options={[
          { value: "all", label: "Toutes", count: counts.all, icon: Building2, tone: "nuit" },
          { value: "active", label: "Actives", count: counts.active, icon: Check, tone: "turquoise" },
          { value: "trial", label: "À l'essai", count: counts.trial, icon: Hourglass, tone: "royal" },
          { value: "late", label: "Échues", count: counts.late, icon: CalendarClock, tone: "corail" },
          { value: "suspended", label: "Suspendues", count: counts.suspended, icon: Ban, tone: "neutre" },
        ]}
      />

      <ListPanel
        label="Liste des entreprises"
        toolbar={
          initialTenants.length > 0 && (
            <>
              <SearchBar value={search} onChange={setSearch} placeholder="Nom, pays ou formule" className="flex-1" />
              <SortSelect value={sort} onChange={setSort} options={SORTS} />
            </>
          )
        }
        pager={rows.length > 0 && pager}
      >
        {rows.length === 0 ? (
          initialTenants.length === 0 ? (
            <EmptyState
              icon={Building2}
              illustration="boutique"
              title="Aucune entreprise"
              description="Ajoutez la première entreprise cliente : son espace est prêt aussitôt, il reste à relier ses postes."
              actionLabel="Ajouter une entreprise"
              actionVariant="default"
              onAction={() => setIsCreateOpen(true)}
            />
          ) : (
            <EmptyState
              icon={Building2}
              title="Aucune entreprise ne correspond"
              description="Aucune ne répond à la fois à la recherche et à l'état choisi."
              actionLabel="Tout afficher"
              onAction={() => {
                setSearch("");
                setFilter("all");
              }}
            />
          )
        ) : (
          <DataTable variant="list" aria-label="Entreprises">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Entreprise</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.state}>État</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.deadline}>Échéance</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.plan}>Formule</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.quotas}>Postes</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.quotas}>Utilisateurs</DataTableHeaderCell>
                <DataTableHeaderCell stickyEnd className={COLUMN.menu}><span className="sr-only">Actions</span></DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {pageRows.map((t) => (
                <DataTableRow key={t.id}>
                  <LeadCell
                    media={<InitialsAvatar name={t.name} />}
                    title={t.name}
                    titleText={t.name}
                    subtitle={
                      <>
                        <span className="@max-[519px]/liste:hidden">{`${t.country || "Pays non renseigné"}, inscrite le ${formatDate(t.createdAt)}`}</span>
                        <span className="flex items-center gap-2 pt-1 @min-[520px]/liste:hidden">
                          <TenantStatePill state={t.licence.state} />
                          {t.licence.deadline && formatDate(t.licence.deadline)}
                        </span>
                      </>
                    }
                    link={<Link href={`/admin/tenants/${t.id}`} prefetch={false} />}
                  />
                  <DataTableCell className={COLUMN.state}><TenantStatePill state={t.licence.state} /></DataTableCell>
                  <DataTableCell className={cn(COLUMN.deadline, "whitespace-nowrap")}>
                    {t.licence.deadline && <span className="block tabular-nums">{formatDate(t.licence.deadline)}</span>}
                    <span className="block text-[13.5px] font-normal text-muted-foreground">{deadlineText(t.licence)}</span>
                  </DataTableCell>
                  <DataTableCell className={cn(COLUMN.plan, "whitespace-nowrap")}>
                    <span className="block">{t.planName ?? "Sans formule"}</span>
                    {t.planName && <span className="block text-[13.5px] font-normal text-muted-foreground tabular-nums">{formatPlanPrice(t.priceXaf, t.billingPeriod)}</span>}
                  </DataTableCell>
                  <DataTableCell className={cn(COLUMN.quotas, "whitespace-nowrap")}><Quota used={t.devicesCount} max={t.maxDevices} /></DataTableCell>
                  <DataTableCell className={cn(COLUMN.quotas, "whitespace-nowrap")}><Quota used={t.usersCount} max={t.maxUsers} /></DataTableCell>
                  <ActionsCell className={COLUMN.menu}>
                    <TenantMenu
                      tenant={t}
                      onExtend={() => {
                        setExtended({ id: t.id, name: t.name, state: t.licence.state, deadline: t.licence.deadline });
                        setIsExtendOpen(true);
                      }}
                      onToggle={() => {
                        setToggled(t);
                        setIsStatusOpen(true);
                      }}
                    />
                  </ActionsCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>

      <CreateTenantPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} plans={plans} />
      <TenantStatusDialog tenant={toggled} open={isStatusOpen} onOpenChange={setIsStatusOpen} />
      <ExtendLicenceDialog tenant={extended} open={isExtendOpen} onOpenChange={setIsExtendOpen} />
    </HubPage>
  );
}
