"use client";

import { useState } from "react";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { DataTable, DataTableBody, DataTableCell, DataTableHead, DataTableHeaderCell, DataTableRow, DateCell } from "@workspace/ui/components/data-table";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row";
import { PageHeader } from "@workspace/ui/components/page-header";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { capitalize } from "@workspace/ui/lib/french";
import { cn } from "@workspace/ui/lib/utils";
import { FeaturesCard, ScoreCard } from "@/components/admin/adoption/adoption-cards";
import { HealthScore, healthFactors } from "@/components/admin/adoption/health-score";
import { StartPath } from "@/components/admin/adoption/start-path";
import { HubPage } from "@/components/admin/hub-page";
import { ExportButton, ListPanel, RefreshButton, usePagedRows } from "@/components/admin/list-controls";
import { RecoveryMeter } from "@/components/admin/recovery-meter";
import { HEALTH_ICONS, HealthPill } from "@/components/admin/state-pills";
import { downloadCsv, formatDateTime, formatNumber, formatRelative, plural } from "@/lib/format";
import type { AdoptionFunnelData, HealthCategory, TenantHealthDetail } from "@/lib/kpi/adoptionQueries";
import { HEALTH, TENANT_STATE } from "@/lib/labels";
import { matchesSearch } from "@/lib/search";

/** Des plus fragiles aux plus actives : celles qui ont besoin d'aide se lisent d'abord. */
const LEVELS: readonly HealthCategory[] = ["churn_risk", "watch", "stable", "champion"];
type Filter = HealthCategory | "all";

function situation(total: number, atRisk: number, watched: number): string {
  if (total === 0) return "Parcours de démarrage et score de santé des entreprises, pour repérer celles qui ont besoin d'aide.";
  if (atRisk === 0) return watched === 0 ? "Aucune entreprise n'a besoin d'aide pour le moment." : `Aucune entreprise à risque, ${formatNumber(watched)} à surveiller.`;
  return `${plural(atRisk, "entreprise")} à risque${watched > 0 ? `, ${formatNumber(watched)} à surveiller` : ""}.`;
}

/** « Essentiel, à l'essai, inscrite depuis moins de 7 jours ». */
const subtitle = (t: TenantHealthDetail) =>
  [t.planName, t.state !== "active" && TENANT_STATE[t.state].label.toLowerCase(), t.health.isGracePeriod && "inscrite depuis moins de 7 jours"].filter(Boolean).join(", ");

const COLUMN = {
  seen: "hidden @min-[650px]/liste:table-cell",
  invoices: "hidden @min-[770px]/liste:table-cell",
  recovery: "hidden @min-[880px]/liste:table-cell",
};

export function AdoptionFunnelView({ initialData, now }: { initialData: AdoptionFunnelData; /** Heure du serveur au moment de la lecture. */ now: number }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, funnelSteps, featuresAdoption, allTenantsHealth } = initialData;
  const [search, setSearch] = useState("");
  const [level, setLevel] = useState<Filter>("all");
  const { distribution, totalTenants } = summary;
  const counts: Record<HealthCategory, number> = {
    champion: distribution.champions,
    stable: distribution.stable,
    watch: distribution.watch,
    churn_risk: distribution.churnRisk,
  };

  const rows = allTenantsHealth
    .filter((t) => (level === "all" || t.health.category === level) && matchesSearch([t.tenantName, t.planName, t.tenantId], search))
    .sort((a, b) => a.health.totalScore - b.health.totalScore || a.tenantName.localeCompare(b.tenantName, "fr"));
  const { pageRows, pager } = usePagedRows(rows, `${level}|${search}`, ["entreprise", "entreprises"]);

  const exportCsv = () =>
    downloadCsv(
      "adoption",
      [
        "Entreprise", "État", "Formule", "Score de santé", "Niveau", "Activité (sur 30)", "Factures (sur 25)", "Synchronisation (sur 25)", "Recouvrement (sur 20)",
        "Jours sans nouvelle", "Factures sur 30 jours", "Facturé FCFA", "Encaissé FCFA", "Taux de recouvrement %", "Inscrite depuis moins de 7 jours", "Identifiant",
      ],
      rows.map((t) => [
        t.tenantName, TENANT_STATE[t.state].label, t.planName, t.health.totalScore, HEALTH[t.health.category].label, ...healthFactors(t).map((f) => f.score),
        t.daysSinceLastSeen, t.invoicesLast30d, t.totalInvoicedXaf, t.totalPaidXaf, t.recoveryRate, t.health.isGracePeriod ? "Oui" : "Non", t.tenantId,
      ]),
    );

  return (
    <HubPage>
      <PageHeader
        illustration="avion"
        title="Adoption"
        description={situation(totalTenants, counts.churn_risk, counts.watch)}
        actions={
          <>
            <RefreshButton />
            <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
          </>
        }
      />
      <StartPath steps={funnelSteps} />
      <FilterCards
        longLabels
        label="Score de santé"
        value={level}
        onValueChange={(value) => setLevel(value as Filter)}
        options={[
          { value: "all", label: "Toutes", count: allTenantsHealth.length, icon: Building2, tone: "nuit" },
          ...LEVELS.map((value) => ({
            value,
            label: HEALTH[value].plural,
            hint: `Score ${HEALTH[value].range}`,
            count: counts[value],
            icon: HEALTH_ICONS[value],
            tone: HEALTH[value].tone,
          })),
        ]}
      />
      <div className="flex flex-wrap items-start gap-5">
        <ListPanel
          label="Score de santé par entreprise"
          className="flex-[999_1_540px]"
          toolbar={allTenantsHealth.length > 0 && <SearchBar value={search} onChange={setSearch} placeholder="Entreprise ou formule" className="flex-1" />}
          pager={rows.length > 0 && pager}
        >
          {rows.length === 0 ? (
            allTenantsHealth.length === 0 ? (
              <EmptyState icon={Building2} illustration="boutique" title="Aucune entreprise" description="Chaque entreprise ajoutée reçoit un score dès son premier jour." />
            ) : (
              <EmptyState
                icon={Building2}
                title="Aucune entreprise ne correspond"
                description="Aucune ne répond à la fois à la recherche et au niveau choisi."
                actionLabel="Tout afficher"
                onAction={() => {
                  setSearch("");
                  setLevel("all");
                }}
              />
            )
          ) : (
            <DataTable variant="list" aria-label="Entreprises, du score le plus faible au plus élevé">
              <DataTableHead>
                <tr>
                  <DataTableHeaderCell>Entreprise</DataTableHeaderCell>
                  <DataTableHeaderCell>Score</DataTableHeaderCell>
                  <DataTableHeaderCell className={COLUMN.seen}>Dernier signal</DataTableHeaderCell>
                  <DataTableHeaderCell align="right" className={COLUMN.invoices}>Factures, 30 jours</DataTableHeaderCell>
                  <DataTableHeaderCell className={COLUMN.recovery}>Déjà réglé</DataTableHeaderCell>
                </tr>
              </DataTableHead>
              <DataTableBody onKeyDown={moveBetweenRows}>
                {pageRows.map((t) => (
                  <DataTableRow key={t.tenantId}>
                    <LeadCell
                      media={<InitialsAvatar name={t.tenantName} />}
                      title={t.tenantName}
                      titleText={t.tenantName}
                      subtitle={
                        <>
                          <span className="@max-[469px]/liste:hidden">{subtitle(t)}</span>
                          <span className="block pt-1 @min-[470px]/liste:hidden"><HealthPill level={t.health.category} /></span>
                        </>
                      }
                      link={<Link href={`/admin/tenants/${t.tenantId}`} prefetch={false} />}
                    />
                    <DataTableCell className="whitespace-nowrap"><HealthScore tenant={t} /></DataTableCell>
                    <DateCell title={t.lastSeenAt ? formatDateTime(t.lastSeenAt) : undefined} className={COLUMN.seen}>
                      {t.lastSeenAt ? capitalize(formatRelative(t.lastSeenAt, now)) : "Aucun poste"}
                    </DateCell>
                    <DataTableCell align="right" className={cn(COLUMN.invoices, "tabular-nums")}>{formatNumber(t.invoicesLast30d)}</DataTableCell>
                    <DataTableCell className={COLUMN.recovery}><RecoveryMeter rate={t.recoveryRate} className="w-24" /></DataTableCell>
                  </DataTableRow>
                ))}
              </DataTableBody>
            </DataTable>
          )}
        </ListPanel>
        <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-5">
          <ScoreCard average={summary.averageHealthScore} tenants={totalTenants} />
          <FeaturesCard features={featuresAdoption} />
        </div>
      </div>
    </HubPage>
  );
}
