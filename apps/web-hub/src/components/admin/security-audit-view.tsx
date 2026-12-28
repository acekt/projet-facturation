"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { FileText, KeyRound, ScrollText, ShieldCheck, UserX } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { EmptyRow, ExportButton, FilterChips, RefreshButton, SearchField, usePagedRows } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { matchesSearch } from "@/lib/search";
import { HubPageHeader } from "@/components/admin/page-header";
import { SidePanel } from "@/components/admin/side-panel";
import { ToneBadge } from "@/components/admin/tone-badge";
import { downloadCsv, formatDateTime, formatNumber } from "@/lib/format";
import type { HubAuditItem, SecurityAuditOverviewData } from "@/lib/kpi/securityQueries";
import { AUDIT_CATEGORY_LABELS, auditAction, auditDetailLabel, auditDetailValue, type AuditCategory, type Tone } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";

const CATEGORIES = Object.keys(AUDIT_CATEGORY_LABELS) as AuditCategory[];
const CATEGORY_TONES: Record<AuditCategory, Tone> = { support: "warning", status: "danger", licence: "info", plan: "info", other: "neutral" };

const actor = (l: HubAuditItem) => l.actorEmail || "Compte supprimé";

export function SecurityAuditView({ initialData }: { initialData: SecurityAuditOverviewData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, logs } = initialData;
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<AuditCategory | "all">("all");
  const [selected, setSelected] = useState<HubAuditItem | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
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
      rows.map((l) => [formatDateTime(l.createdAt), l.label, AUDIT_CATEGORY_LABELS[l.category], actor(l), l.tenantName ?? "", l.reason ?? "", l.ipAddress ?? "", l.userAgent ?? "", l.action, l.targetId ?? "", l.id]),
    );

  return (
    <div className="space-y-6">
      <HubPageHeader icon={ScrollText} title="Journal d'audit" description="Actions des super-administrateurs, avec leur motif et leur date. Une entrée ne peut être ni modifiée ni supprimée depuis le Hub.">
        <RefreshButton />
        <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard title="Actions enregistrées" value={formatNumber(summary.totalLogs)} variant="indigo" icon={<FileText className="h-4 w-4" aria-hidden="true" />} description="Depuis la mise en service du Hub" />
        <KpiCard title="Accès support ouverts" value={formatNumber(summary.breakGlassCount)} variant={summary.breakGlassCount > 0 ? "amber" : "default"} icon={<KeyRound className="h-4 w-4" aria-hidden="true" />} description="Consultations de documents d'une entreprise" />
        <KpiCard title="Suspensions" value={formatNumber(summary.suspensionsCount)} variant={summary.suspensionsCount > 0 ? "rose" : "default"} icon={<UserX className="h-4 w-4" aria-hidden="true" />} description="Entreprises suspendues à la main" />
        <KpiCard title="Super-administrateurs" value={formatNumber(summary.uniqueActorsCount)} variant="emerald" icon={<ShieldCheck className="h-4 w-4" aria-hidden="true" />} description="Comptes ayant fait au moins une action" />
      </div>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} placeholder="Compte, action, motif ou entreprise…" />
          <FilterChips<AuditCategory | "all">
            label="Filtrer par catégorie"
            value={category}
            onChange={setCategory}
            options={[
              { value: "all", label: "Toutes", count: items.length },
              ...CATEGORIES.map((c) => ({ value: c, label: AUDIT_CATEGORY_LABELS[c], count: items.filter((l) => l.category === c).length })),
            ]}
          />
        </div>
        {isPartial && (
          <p className="text-xs text-muted-foreground">
            Les compteurs, la recherche et l&apos;export portent sur les {formatNumber(logs.length)} actions les plus récentes, sur {formatNumber(summary.totalLogs)}.
          </p>
        )}

        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Date</th>
                  <th className={TABLE.th}>Action</th>
                  <th className={TABLE.th}>Super-administrateur</th>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Motif</th>
                  <th className={TABLE.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {pageRows.map((l) => (
                  <tr key={l.id} className={TABLE.row}>
                    <td className={`${TABLE.td} text-muted-foreground tabular-nums whitespace-nowrap`}>{formatDateTime(l.createdAt)}</td>
                    <td className={TABLE.td}><ToneBadge tone={/reactivate/i.test(l.action) ? "success" : CATEGORY_TONES[l.category]}>{l.label}</ToneBadge></td>
                    <td className={`${TABLE.td} text-foreground`}>{actor(l)}</td>
                    <td className={TABLE.td}>
                      {l.tenantId ? (
                        <Link href={`/admin/tenants/${l.tenantId}`} className="text-foreground hover:text-primary hover:underline">{l.tenantName || "Entreprise supprimée"}</Link>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className={`${TABLE.td} text-muted-foreground max-w-xs`}><span className="line-clamp-2 break-words">{l.reason || "—"}</span></td>
                    <td className={TABLE.tdRight}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 px-2.5"
                        aria-label={`Détail de l'action « ${l.label} » du ${formatDateTime(l.createdAt)}`}
                        onClick={() => {
                          setSelected(l);
                          setIsDetailOpen(true);
                        }}
                      >
                        Détail
                      </Button>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && <EmptyRow colSpan={6}>{logs.length === 0 ? "Aucune action enregistrée." : "Aucune action ne correspond à ces critères."}</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
        {rows.length > 0 && pager}
      </div>

      <AuditDetailPanel log={selected} open={isDetailOpen} onOpenChange={setIsDetailOpen} />
    </div>
  );
}

function AuditDetailPanel({ log, open, onOpenChange }: { log: HubAuditItem | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  if (!log) return null;
  const details = Object.entries(log.metadata || {}).filter(([key]) => !["ipAddress", "userAgent"].includes(key));
  const line = (label: string, value: ReactNode) => (
    <div key={label} className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-3 gap-y-0.5 py-2 border-b border-border/60 last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-foreground break-words min-w-0">{value}</dd>
    </div>
  );
  return (
    <SidePanel open={open} onOpenChange={onOpenChange} icon={ScrollText} title={auditAction(log.action).label} description={`${formatDateTime(log.createdAt)}, par ${actor(log)}`}>
      <dl className="text-xs">
        {line("Motif", log.reason || "Non renseigné")}
        {line("Entreprise", log.tenantName || (log.tenantId ? "Entreprise supprimée" : "Aucune"))}
        {line("Adresse IP", log.ipAddress || "Non enregistrée")}
        {line("Navigateur", log.userAgent || "Non enregistré")}
        {line("Code de l'action", <span className="font-mono">{log.action}</span>)}
        {line("Identifiant", <span className="font-mono break-all">{log.id}</span>)}
      </dl>
      {details.length > 0 && (
        <div className="space-y-1">
          <h3 className="text-xs font-semibold text-foreground">Détails enregistrés</h3>
          <dl className="text-xs">{details.map(([key, value]) => line(auditDetailLabel(key), auditDetailValue(key, value)))}</dl>
        </div>
      )}
    </SidePanel>
  );
}
