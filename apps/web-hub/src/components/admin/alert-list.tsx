"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BellRing, CheckCheck, CircleCheck, Hand, Layers } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { EmptyState } from "@workspace/ui/components/empty-state";
import { FilterCards } from "@workspace/ui/components/filter-cards";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { SearchBar } from "@workspace/ui/components/search-bar";
import { FilterSelect, ListPanel, usePagedRows } from "@/components/admin/list-controls";
import { AlertStatusPill, SeverityPill } from "@/components/admin/state-pills";
import { useToast } from "@/components/admin/toast-context";
import { alertLook } from "@/lib/alert-look";
import { formatDateTime, formatNumber } from "@/lib/format";
import type { AlertItem } from "@/lib/kpi/alerts";
import { resolveAlertAction } from "@/lib/kpi/announcementActions";
import { matchesSearch } from "@/lib/search";

/** « À traiter » compte les mêmes alertes que la cloche et le centre de contrôle : celles que personne n'a prises en charge. */
type StatusFilter = "all" | AlertItem["status"];
type SeverityFilter = "all" | AlertItem["severity"];

const SEVERITIES: ReadonlyArray<{ value: SeverityFilter; label: string }> = [
  { value: "all", label: "Toutes les gravités" },
  { value: "critical", label: "Critiques" },
  { value: "warning", label: "Avertissements" },
  { value: "info", label: "Informations" },
];

export function AlertList({ alerts, total }: { alerts: AlertItem[]; /** Clôturées anciennes comprises. */ total: number }) {
  const router = useRouter();
  const toast = useToast();
  const [status, setStatus] = useState<StatusFilter>("open");
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const count = (value: AlertItem["status"]) => alerts.filter((a) => a.status === value).length;
  const rows = alerts.filter(
    (a) => (status === "all" || a.status === status) && (severity === "all" || a.severity === severity) && matchesSearch([a.tenantName, a.title, a.message], search),
  );
  const { pageRows, pager } = usePagedRows(rows, `${status}|${severity}|${search}`, ["alerte", "alertes"]);

  const change = async (alert: AlertItem, next: "acknowledged" | "resolved") => {
    setBusyId(alert.id);
    try {
      const res = await resolveAlertAction(alert.id, next);
      if (res.success) {
        toast.success(
          next === "resolved" ? "Alerte clôturée" : "Alerte prise en charge",
          next === "resolved" ? "Elle ne sera pas recréée avant 24 heures, même si le problème persiste." : "Elle reste visible jusqu'à sa clôture.",
        );
        router.refresh();
      } else {
        toast.error("L'alerte n'a pas été modifiée", res.error);
      }
    } catch {
      toast.error("L'alerte n'a pas été modifiée", "La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.");
    } finally {
      setBusyId(null);
    }
  };

  const filtered = severity !== "all" || search !== "";
  return (
    <div className="space-y-5">
      <FilterCards
        longLabels
        label="État des alertes"
        value={status}
        onValueChange={(value) => setStatus(value as StatusFilter)}
        options={[
          { value: "open", label: "À traiter", count: count("open"), icon: BellRing, tone: count("open") > 0 ? "corail" : "nuit" },
          { value: "acknowledged", label: "Prises en charge", count: count("acknowledged"), icon: Hand, tone: "ambre" },
          { value: "resolved", label: "Clôturées", count: count("resolved"), icon: CheckCheck, tone: "turquoise" },
          { value: "all", label: "Toutes", count: alerts.length, icon: Layers, tone: "nuit" },
        ]}
      />
      <ListPanel
        label="Liste des alertes"
        toolbar={
          alerts.length > 0 && (
            <>
              <SearchBar value={search} onChange={setSearch} placeholder="Entreprise ou alerte" className="flex-1" />
              <FilterSelect label="Gravité" value={severity} onChange={setSeverity} options={SEVERITIES} />
            </>
          )
        }
        pager={rows.length > 0 && pager}
      >
        {rows.length === 0 ? (
          filtered ? (
            <EmptyState
              icon={BellRing}
              title="Aucune alerte ne correspond"
              description="Aucune ne répond à la fois à la recherche, à la gravité et à l'état choisis."
              actionLabel="Effacer les filtres"
              onAction={() => {
                setSearch("");
                setSeverity("all");
              }}
            />
          ) : (
            <EmptyState
              icon={CircleCheck}
              illustration={status === "open" || status === "all" ? "bouclier" : undefined}
              title={status === "open" ? "Rien à traiter" : status === "acknowledged" ? "Aucune alerte prise en charge" : status === "resolved" ? "Aucune alerte clôturée" : "Aucune alerte"}
              description={
                status === "acknowledged"
                  ? "Prendre une alerte en charge signale aux autres que quelqu'un s'en occupe."
                  : status === "resolved"
                    ? "Une alerte clôturée reste ici, avec sa date."
                    : "Une erreur de synchronisation, un poste silencieux ou une licence à renouveler s'affichera ici."
              }
            />
          )
        ) : (
          <ul className="px-2.5 pb-2">
            {pageRows.map((alert) => {
              const { icon, tone } = alertLook(alert);
              const busy = busyId === alert.id;
              return (
                <li key={alert.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-border px-3.5 py-3.5 first:border-t-0">
                  <div className="flex min-w-0 flex-[1_1_340px] items-start gap-3.5">
                    <IconBubble icon={icon} tone={tone} className="size-[42px] [&_svg]:size-5" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <h2 className="min-w-0 text-[15px] leading-snug font-semibold break-words">
                          {alert.tenantId ? (
                            <Link href={`/admin/tenants/${alert.tenantId}`} prefetch={false} className="rounded-sm hover:text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring">
                              {alert.tenantName || "Entreprise sans nom"}
                            </Link>
                          ) : (
                            alert.title
                          )}
                        </h2>
                        <SeverityPill severity={alert.severity} />
                        {alert.status !== "open" && status === "all" && <AlertStatusPill status={alert.status} />}
                      </div>
                      <p className="pt-0.5 text-sm text-pretty break-words text-foreground">{alert.message}</p>
                      <p className="text-[13.5px] text-muted-foreground tabular-nums">
                        {`Déclenchée le ${formatDateTime(alert.createdAt)}`}
                        {alert.resolvedAt && `, clôturée le ${formatDateTime(alert.resolvedAt)}`}
                      </p>
                    </div>
                  </div>
                  {alert.status !== "resolved" && (
                    <div className="flex flex-wrap items-center gap-2 pl-[58px] @min-[720px]/liste:pl-0">
                      {alert.status === "open" && (
                        <Button variant="soft" size="sm" disabled={busy} onClick={() => change(alert, "acknowledged")}>Prendre en charge</Button>
                      )}
                      <Button variant="outline" size="sm" disabled={busy} onClick={() => change(alert, "resolved")}>Clôturer</Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </ListPanel>
      {(status === "resolved" || status === "all") && total > alerts.length && (
        <p className="px-1 text-sm text-muted-foreground">
          {`Seules les alertes clôturées les plus récentes sont affichées (${formatNumber(total)} alertes au total).`}
        </p>
      )}
    </div>
  );
}
