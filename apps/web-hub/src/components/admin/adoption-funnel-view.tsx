"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight, HeartPulse, Sparkles, TrendingUp, TriangleAlert, UserCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { cn } from "@workspace/ui/lib/utils";
import { EmptyRow, ExportButton, FilterChips, RefreshButton, SearchField, usePagedRows } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { matchesSearch } from "@/lib/search";
import { HubPageHeader } from "@/components/admin/page-header";
import { RecoveryMeter } from "@/components/admin/recovery-meter";
import { TenantStateBadge, ToneBadge } from "@/components/admin/tone-badge";
import { downloadCsv, formatDateTime, formatNumber, formatPercent, formatRelative, plural } from "@/lib/format";
import type { AdoptionFunnelData, HealthCategory, TenantHealthDetail } from "@/lib/kpi/adoptionQueries";
import { HEALTH, TENANT_STATE, type Tone } from "@/lib/labels";

const CATEGORIES: HealthCategory[] = ["champion", "stable", "watch", "churn_risk"];
const BAR: Record<Tone, string> = { success: "bg-accent", info: "bg-primary", warning: "bg-amber-500", danger: "bg-destructive", neutral: "bg-muted-foreground" };

const factors = (t: TenantHealthDetail) => [
  { label: "Activité", score: t.health.activityScore, max: 30 },
  { label: "Factures", score: t.health.volumeScore, max: 25 },
  { label: "Synchronisation", score: t.health.syncQualityScore, max: 25 },
  { label: "Recouvrement", score: t.health.recoveryScore, max: 20 },
];

function Bar({ value, className }: { value: number; className?: string }) {
  return (
    <div className="w-full bg-secondary h-1.5 rounded-full overflow-hidden" aria-hidden="true">
      <div className={cn("h-full rounded-full", className ?? "bg-primary")} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  );
}

export function AdoptionFunnelView({ initialData }: { initialData: AdoptionFunnelData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, funnelSteps, featuresAdoption, allTenantsHealth } = initialData;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<HealthCategory | "all">("all");

  const total = summary.totalTenants;
  const counts: Record<HealthCategory, number> = {
    champion: summary.distribution.champions,
    stable: summary.distribution.stable,
    watch: summary.distribution.watch,
    churn_risk: summary.distribution.churnRisk,
  };
  const rows = allTenantsHealth
    .filter((t) => (category === "all" || t.health.category === category) && matchesSearch([t.tenantName, t.planName, t.tenantId], search))
    .sort((a, b) => a.health.totalScore - b.health.totalScore);
  const { pageRows, pager } = usePagedRows(rows, `${category}|${search}`, ["entreprise", "entreprises"]);

  const exportCsv = () =>
    downloadCsv(
      "adoption",
      [
        "Entreprise", "Statut", "Formule", "Score de santé", "Niveau", "Activité (sur 30)", "Factures (sur 25)", "Synchronisation (sur 25)", "Recouvrement (sur 20)",
        "Jours sans nouvelle", "Factures sur 30 jours", "Facturé FCFA", "Encaissé FCFA", "Taux de recouvrement %", "Inscrite depuis moins de 7 jours", "Identifiant",
      ],
      rows.map((t) => [
        t.tenantName, TENANT_STATE[t.state].label, t.planName, t.health.totalScore, HEALTH[t.health.category].label, ...factors(t).map((f) => f.score),
        t.daysSinceLastSeen, t.invoicesLast30d, t.totalInvoicedXaf, t.totalPaidXaf, t.recoveryRate, t.health.isGracePeriod ? "Oui" : "Non", t.tenantId,
      ]),
    );

  return (
    <div className="space-y-6">
      <HubPageHeader icon={TrendingUp} title="Adoption" description="Parcours de démarrage des entreprises et score de santé, pour repérer celles qui ont besoin d'aide.">
        <RefreshButton />
        <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard title="Premier règlement encaissé" value={total > 0 ? formatPercent(summary.globalActivationRate) : "—"} variant="emerald" icon={<UserCheck className="h-4 w-4" aria-hidden="true" />} description="Part des entreprises allées au bout du parcours" />
        <KpiCard title="Score de santé moyen" value={total > 0 ? `${summary.averageHealthScore} sur 100` : "—"} variant="indigo" icon={<HeartPulse className="h-4 w-4" aria-hidden="true" />} description={`Sur ${plural(total, "entreprise")}`} />
        <KpiCard title="Entreprises très actives" value={formatNumber(counts.champion)} variant="emerald" icon={<Sparkles className="h-4 w-4" aria-hidden="true" />} description="Score de 80 ou plus" />
        <KpiCard title="Entreprises à risque" value={formatNumber(counts.churn_risk)} variant={counts.churn_risk > 0 ? "rose" : "emerald"} icon={<TriangleAlert className="h-4 w-4" aria-hidden="true" />} description="Score inférieur à 40" />
      </div>

      <section className="p-5 rounded-2xl bg-card border border-border shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-bold text-foreground">Parcours de démarrage</h2>
          <p className="text-xs text-muted-foreground mt-0.5">De l&apos;inscription au premier règlement encaissé</p>
        </div>
        <ol className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {funnelSteps.map((step, i) => (
            <li key={step.id} className="p-4 rounded-xl bg-secondary/40 border border-border flex flex-col gap-3 text-xs">
              <div className="space-y-1">
                <h3 className="font-semibold text-foreground">{step.label}</h3>
                <p className="text-muted-foreground">{step.description}</p>
              </div>
              <div className="mt-auto space-y-2">
                <p className="text-foreground">
                  <span className="text-2xl font-bold tabular-nums">{step.count}</span>{" "}
                  <span className="text-muted-foreground">soit {formatPercent(step.overallRate)} du total</span>
                </p>
                <Bar value={step.overallRate} />
                <p className="text-muted-foreground">{i === 0 ? "Point de départ" : `${formatPercent(step.conversionRate)} de l'étape précédente`}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="p-5 rounded-2xl bg-card border border-border shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Répartition des scores de santé</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Activité sur 30, factures du mois sur 25, synchronisation sur 25, recouvrement sur 20</p>
          </div>
          <ul className="space-y-3 text-xs">
            {CATEGORIES.map((c) => (
              <li key={c} className="space-y-1.5">
                <div className="flex justify-between gap-3">
                  <span className="text-foreground font-medium">{HEALTH[c].plural} <span className="text-muted-foreground font-normal">({HEALTH[c].range})</span></span>
                  <span className="tabular-nums font-semibold text-foreground">{counts[c]}</span>
                </div>
                <Bar value={total > 0 ? (counts[c] / total) * 100 : 0} className={BAR[HEALTH[c].tone]} />
              </li>
            ))}
          </ul>
        </section>
        <section className="p-5 rounded-2xl bg-card border border-border shadow-xs space-y-4">
          <div>
            <h2 className="text-base font-bold text-foreground">Fonctions utilisées</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Part des entreprises qui utilisent chaque fonction</p>
          </div>
          <ul className="space-y-3 text-xs">
            {featuresAdoption.map((f) => (
              <li key={f.featureKey} className="space-y-1.5">
                <div className="flex justify-between gap-3">
                  <span className="text-foreground font-medium">{f.label}</span>
                  <span className="tabular-nums text-foreground">{f.adoptedCount} sur {f.totalCount} <span className="text-muted-foreground">({formatPercent(f.percentage)})</span></span>
                </div>
                <Bar value={f.percentage} />
              </li>
            ))}
          </ul>
        </section>
      </div>

      <section className="space-y-4">
        <div>
          <h2 className="text-base font-bold text-foreground">Score de santé par entreprise</h2>
          <p className="text-xs text-muted-foreground mt-0.5">Les scores les plus faibles en premier</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} placeholder="Entreprise ou formule…" />
          <FilterChips<HealthCategory | "all">
            label="Filtrer par score de santé"
            value={category}
            onChange={setCategory}
            options={[
              { value: "all", label: "Toutes", count: allTenantsHealth.length },
              ...[...CATEGORIES].reverse().map((c) => ({ value: c, label: HEALTH[c].plural, count: counts[c] })),
            ]}
          />
        </div>
        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Score de santé</th>
                  <th className={TABLE.th}>Détail du score</th>
                  <th className={TABLE.th}>Dernier signe de vie</th>
                  <th className={TABLE.thRight}>Factures sur 30 jours</th>
                  <th className={TABLE.th}>Recouvrement</th>
                  <th className={TABLE.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {pageRows.map((t) => {
                  const health = HEALTH[t.health.category];
                  return (
                    <tr key={t.tenantId} className={TABLE.row}>
                      <td className={TABLE.td}>
                        <div className="flex flex-wrap items-center gap-2">
                          <Link href={`/admin/tenants/${t.tenantId}`} className="font-semibold text-foreground hover:text-primary hover:underline">{t.tenantName}</Link>
                          {t.state !== "active" && <TenantStateBadge state={t.state} />}
                        </div>
                        <div className="text-muted-foreground">{t.planName}{t.health.isGracePeriod && ", inscrite depuis moins de 7 jours"}</div>
                      </td>
                      <td className={`${TABLE.td} whitespace-nowrap`}>
                        <span className="font-bold text-sm tabular-nums text-foreground mr-2">{t.health.totalScore}</span>
                        <ToneBadge tone={health.tone}>{health.label}</ToneBadge>
                      </td>
                      <td className={TABLE.td}>
                        <dl className="grid grid-cols-[auto_auto] w-max gap-x-3 gap-y-0.5 text-muted-foreground">
                          {factors(t).map((f) => (
                            <div key={f.label} className="contents">
                              <dt>{f.label}</dt>
                              <dd className="tabular-nums text-right text-foreground">{f.score}/{f.max}</dd>
                            </div>
                          ))}
                        </dl>
                      </td>
                      <td className={`${TABLE.td} text-muted-foreground`} title={t.lastSeenAt ? formatDateTime(t.lastSeenAt) : undefined}>
                        {t.lastSeenAt ? formatRelative(t.lastSeenAt) : "Aucun poste relié"}
                        <div>{t.syncSuccessRate === null ? "Aucune synchronisation sur 30 jours" : `${formatPercent(t.syncSuccessRate)} de synchronisations réussies`}</div>
                      </td>
                      <td className={TABLE.tdRight}>{formatNumber(t.invoicesLast30d)}</td>
                      <td className={TABLE.td}><RecoveryMeter rate={t.recoveryRate} className="w-24" /></td>
                      <td className={TABLE.tdRight}>
                        <Button asChild variant="outline" size="sm" className="text-xs h-7 px-2.5">
                          <Link href={`/admin/tenants/${t.tenantId}`} aria-label={`Ouvrir la fiche de ${t.tenantName}`}>
                            Fiche
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && <EmptyRow colSpan={7}>{total === 0 ? "Aucune entreprise pour le moment." : "Aucune entreprise ne correspond à ces critères."}</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
        {rows.length > 0 && pager}
      </section>
    </div>
  );
}
