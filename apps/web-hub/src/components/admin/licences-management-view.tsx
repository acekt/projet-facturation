"use client";

import { useState } from "react";
import Link from "next/link";
import { BadgeCheck, CalendarClock, CalendarDays, CalendarPlus, CalendarX, CircleCheck, Plus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow } from "@workspace/ui/components/data-table";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { ofName } from "@workspace/ui/lib/french";
import { cn } from "@workspace/ui/lib/utils";
import { ExtendLicenceDialog, type LicenceToExtend } from "@/components/admin/extend-licence-dialog";
import { HubPage } from "@/components/admin/hub-page";
import { CreatePlanPanel } from "@/components/admin/licences/create-plan-panel";
import { PlanCards } from "@/components/admin/licences/plan-cards";
import { ListPanel, RefreshButton, usePagedRows } from "@/components/admin/list-controls";
import { TenantStatePill } from "@/components/admin/state-pills";
import { formatDate, formatFcfa, plural } from "@/lib/format";
import type { ExpiringTenantLicense, PlansAndLicencesData } from "@/lib/kpi/licenceActions";
import { deadlineText } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";

/** Ce qui se termine dans la semaine passe avant le reste du mois, comme au centre de contrôle. */
type When = "all" | "late" | "soon" | "month";
const whenOf = ({ daysRemaining }: Pick<ExpiringTenantLicense, "daysRemaining">): Exclude<When, "all"> => (daysRemaining < 0 ? "late" : daysRemaining <= 7 ? "soon" : "month");
const INK: Record<Exclude<When, "all">, string> = { late: "text-corail-ink", soon: "text-ambre-ink", month: "text-muted-foreground" };

const COLUMN = {
  deadline: "hidden @min-[520px]/liste:table-cell",
  state: "hidden @min-[620px]/liste:table-cell",
  plan: "hidden @min-[820px]/liste:table-cell",
};

function RenewalsList({ licences, onExtend }: { licences: ExpiringTenantLicense[]; onExtend: (licence: ExpiringTenantLicense) => void }) {
  const [when, setWhen] = useState<When>("all");
  const rows = licences.filter((l) => when === "all" || whenOf(l) === when);
  const { pageRows, pager } = usePagedRows(rows, when, ["licence", "licences"]);
  const count = (value: Exclude<When, "all">) => licences.filter((l) => whenOf(l) === value).length;

  if (licences.length === 0) {
    return (
      <ListPanel label="Licences à prolonger">
        <EmptyState icon={CircleCheck} illustration="bouclier" title="Rien à prolonger" description="Aucune licence et aucun essai n'arrive à échéance dans les 30 jours." />
      </ListPanel>
    );
  }
  return (
    <div className="space-y-4">
      <FilterCards
        longLabels
        label="Échéance des licences"
        value={when}
        onValueChange={(value) => setWhen(value as When)}
        options={[
          { value: "all", label: "Toutes", count: licences.length, icon: BadgeCheck, tone: "nuit" },
          { value: "late", label: "Échéance passée", count: count("late"), icon: CalendarX, tone: "corail" },
          { value: "soon", label: "Dans les 7 jours", count: count("soon"), icon: CalendarClock, tone: "ambre" },
          { value: "month", label: "Plus tard dans le mois", count: count("month"), icon: CalendarDays, tone: "royal" },
        ]}
      />
      <ListPanel label="Licences à prolonger" pager={rows.length > 0 && pager} className="pt-1.5">
        {rows.length === 0 ? (
          <EmptyState icon={BadgeCheck} title="Aucune licence dans cette période" description="Choisissez une autre période pour retrouver les licences à prolonger." actionLabel="Tout afficher" onAction={() => setWhen("all")} />
        ) : (
          <DataTable variant="list" aria-label="Licences à prolonger">
            <DataTableHead>
              <tr>
                <DataTableHeaderCell>Entreprise</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.state}>État</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.plan}>Formule</DataTableHeaderCell>
                <DataTableHeaderCell className={COLUMN.deadline}>Échéance</DataTableHeaderCell>
                <DataTableHeaderCell><span className="sr-only">Prolonger la licence</span></DataTableHeaderCell>
              </tr>
            </DataTableHead>
            <DataTableBody onKeyDown={moveBetweenRows}>
              {pageRows.map((l) => (
                <DataTableRow key={l.tenantId}>
                  <LeadCell
                    media={<InitialsAvatar name={l.tenantName} />}
                    title={l.tenantName}
                    titleText={l.tenantName}
                    subtitle={
                      <>
                        <span className="@max-[519px]/liste:hidden @min-[820px]/liste:hidden">{l.planName}</span>
                        <span className={cn("@min-[520px]/liste:hidden", INK[whenOf(l)])}>{deadlineText({ daysLeft: l.daysRemaining, state: l.state })}</span>
                      </>
                    }
                    link={<Link href={`/admin/tenants/${l.tenantId}`} prefetch={false} />}
                  />
                  <DataTableCell className={COLUMN.state}><TenantStatePill state={l.state} /></DataTableCell>
                  <DataTableCell className={cn(COLUMN.plan, "whitespace-nowrap")}>{l.planName}</DataTableCell>
                  <DataTableCell className={cn(COLUMN.deadline, "whitespace-nowrap")}>
                    <span className="block tabular-nums">{formatDate(l.licenseExpiresAt)}</span>
                    <span className={cn("block text-[13.5px]", INK[whenOf(l)])}>{deadlineText({ daysLeft: l.daysRemaining, state: l.state })}</span>
                  </DataTableCell>
                  <DataTableCell align="right" className="relative z-[1] w-px pl-0 whitespace-nowrap">
                    <Button size="sm" variant="soft" aria-label={`Prolonger la licence ${ofName(l.tenantName)}`} onClick={() => onExtend(l)}>
                      <CalendarPlus aria-hidden="true" />
                      <span className="@max-[519px]/liste:hidden">Prolonger</span>
                    </Button>
                  </DataTableCell>
                </DataTableRow>
              ))}
            </DataTableBody>
          </DataTable>
        )}
      </ListPanel>
    </div>
  );
}

export function LicencesManagementView({ initialData }: { initialData: PlansAndLicencesData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, plans, expiringLicenses } = initialData;
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toExtend, setToExtend] = useState<LicenceToExtend | null>(null);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  useUrlAction("new", () => setIsCreateOpen(true));

  return (
    <HubPage className="space-y-7">
      <PageHeader
        illustration="badge"
        title="Formules et licences"
        description={
          summary.expiringCount > 0
            ? `${plural(summary.expiringCount, "licence échue ou à prolonger", "licences échues ou à prolonger")} dans les 30 jours.`
            : "Aucune licence à prolonger dans les 30 jours."
        }
        actions={
          <>
            <RefreshButton />
            <Button onClick={() => setIsCreateOpen(true)}>
              <Plus aria-hidden="true" />
              Créer une formule
            </Button>
          </>
        }
      />

      <section aria-labelledby="catalogue-formules">
        <div className="pb-3">
          <h2 id="catalogue-formules" className="title-card">Formules</h2>
          {plans.length > 0 && (
            <p className="text-sm text-muted-foreground tabular-nums">
              {`${plural(summary.activeSubscribers, "entreprise en service", "entreprises en service")}, ${formatFcfa(summary.mrrTotalXaf)} d'abonnements par mois. Les essais ne rapportent rien, une formule annuelle compte pour un douzième.`}
            </p>
          )}
        </div>
        {plans.length === 0 ? (
          <div className="panel">
            <EmptyState
              icon={BadgeCheck}
              illustration="badge"
              title="Aucune formule"
              description="Une formule fixe un prix et le nombre d'utilisateurs et de postes autorisés. Créez la première."
              actionLabel="Créer une formule"
              actionVariant="default"
              onAction={() => setIsCreateOpen(true)}
            />
          </div>
        ) : (
          <PlanCards plans={plans} />
        )}
      </section>

      <section aria-labelledby="licences-a-prolonger">
        <div className="pb-3">
          <h2 id="licences-a-prolonger" className="title-card">Licences à prolonger</h2>
          <p className="text-sm text-muted-foreground">Licences et essais échus, ou à échéance dans les 30 jours.</p>
        </div>
        <RenewalsList
          licences={expiringLicenses}
          onExtend={(l) => {
            setToExtend({ id: l.tenantId, name: l.tenantName, state: l.state, deadline: l.licenseExpiresAt });
            setIsExtendOpen(true);
          }}
        />
      </section>

      <ExtendLicenceDialog tenant={toExtend} open={isExtendOpen} onOpenChange={setIsExtendOpen} />
      <CreatePlanPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} />
    </HubPage>
  );
}
