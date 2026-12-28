"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, BellRing, CheckCircle2, Megaphone, Plus, Send } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { EmptyRow, FilterChips, RefreshButton, SectionTabs, usePagedRows } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { HubPageHeader } from "@/components/admin/page-header";
import { FIELD_CLASS, PanelError, PanelField, SidePanel, TEXTAREA_CLASS } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { ToneBadge } from "@/components/admin/tone-badge";
import { formatDate, formatDateTime, formatNumber, localDay } from "@/lib/format";
import {
  createAnnouncementAction, resolveAlertAction, toggleAnnouncementAction,
  type AlertItem, type AnnouncementItem, type AnnouncementsAndAlertsData, type AnnouncementState,
} from "@/lib/kpi/announcementActions";
import { ALERT_STATUS, ANNOUNCEMENT_LEVELS, SEVERITY, type Tone } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";

type Tab = "alerts" | "announcements";
type SeverityFilter = "all" | AlertItem["severity"];
type StatusFilter = "todo" | "all" | AlertItem["status"];

const ANNOUNCEMENT_STATE: Record<AnnouncementState, { label: string; tone: Tone }> = {
  live: { label: "En ligne", tone: "success" },
  scheduled: { label: "Programmée", tone: "info" },
  ended: { label: "Terminée", tone: "neutral" },
  paused: { label: "Retirée", tone: "warning" },
};
const CONNECTION_ERROR = "La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.";

export function AnnouncementsAlertsView({ initialData }: { initialData: AnnouncementsAndAlertsData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, announcements, alerts, tenants } = initialData;
  const [tab, setTab] = useState<Tab>("alerts");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  useUrlAction("tab", (value) => setTab(value === "announcements" ? "announcements" : "alerts"));
  useUrlAction("new", () => {
    setTab("announcements");
    setIsCreateOpen(true);
  });

  return (
    <div className="space-y-6">
      <HubPageHeader icon={BellRing} title="Annonces et alertes" description="Alertes de supervision à traiter, et messages affichés sur les postes des entreprises.">
        <RefreshButton />
        <Button size="sm" className="text-xs" onClick={() => setIsCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Nouvelle annonce
        </Button>
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <KpiCard
          title="Alertes ouvertes"
          value={formatNumber(summary.openAlerts)}
          variant={summary.openAlerts > 0 ? "amber" : "emerald"}
          icon={<BellRing className="h-4 w-4" aria-hidden="true" />}
          description={summary.openAlerts > 0 ? "Pas encore prises en charge" : "Rien à traiter"}
        />
        <KpiCard
          title="Alertes critiques"
          value={formatNumber(summary.criticalAlerts)}
          variant={summary.criticalAlerts > 0 ? "rose" : "emerald"}
          icon={<AlertTriangle className="h-4 w-4" aria-hidden="true" />}
          description="Parmi les alertes ouvertes"
        />
        <KpiCard title="Annonces en ligne" value={formatNumber(summary.activeAnnouncements)} variant="indigo" icon={<Megaphone className="h-4 w-4" aria-hidden="true" />} description="Affichées en ce moment sur les postes" />
      </div>

      <SectionTabs<Tab>
        label="Annonces et alertes"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: "alerts", label: "Alertes", count: alerts.filter((a) => a.status !== "resolved").length },
          { value: "announcements", label: "Annonces", count: announcements.length },
        ]}
      />

      {tab === "alerts" ? <AlertList alerts={alerts} total={summary.totalAlerts} /> : <AnnouncementTable announcements={announcements} />}
      <CreateAnnouncementPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} tenants={tenants} onCreated={() => setTab("announcements")} />
    </div>
  );
}

function AlertList({ alerts, total }: { alerts: AlertItem[]; total: number }) {
  const router = useRouter();
  const toast = useToast();
  const [severity, setSeverity] = useState<SeverityFilter>("all");
  const [status, setStatus] = useState<StatusFilter>("todo");
  const [busyId, setBusyId] = useState<string | null>(null);

  const matchesStatus = (a: AlertItem, s: StatusFilter) => s === "all" || (s === "todo" ? a.status !== "resolved" : a.status === s);
  const rows = alerts.filter((a) => (severity === "all" || a.severity === severity) && matchesStatus(a, status));
  const { pageRows, pager } = usePagedRows(rows, `${severity}|${status}`, ["alerte", "alertes"]);
  const count = (s: StatusFilter) => alerts.filter((a) => matchesStatus(a, s)).length;

  const change = async (alert: AlertItem, next: "acknowledged" | "resolved") => {
    setBusyId(alert.id);
    try {
      const res = await resolveAlertAction(alert.id, next);
      if (res.success) {
        toast.success(
          next === "resolved" ? "Alerte clôturée" : "Alerte prise en charge",
          next === "resolved" ? "Elle ne sera pas recréée avant 24 heures, même si le problème persiste." : "Elle reste affichée jusqu'à sa clôture.",
        );
        router.refresh();
      } else {
        toast.error("L'alerte n'a pas été modifiée", res.error);
      }
    } catch {
      toast.error("L'alerte n'a pas été modifiée", CONNECTION_ERROR);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <FilterChips<StatusFilter>
          label="Filtrer par état"
          value={status}
          onChange={setStatus}
          options={[
            { value: "todo", label: "À traiter", count: count("todo") },
            { value: "open", label: "Ouvertes", count: count("open") },
            { value: "acknowledged", label: "Prises en charge", count: count("acknowledged") },
            { value: "resolved", label: "Clôturées", count: count("resolved") },
            { value: "all", label: "Toutes", count: alerts.length },
          ]}
        />
        <FilterChips<SeverityFilter>
          label="Filtrer par gravité"
          value={severity}
          onChange={setSeverity}
          options={[
            { value: "all", label: "Toutes gravités" },
            { value: "critical", label: "Critiques" },
            { value: "warning", label: "Avertissements" },
            { value: "info", label: "Informations" },
          ]}
        />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card py-12 px-4 text-center text-xs text-muted-foreground">
          <CheckCircle2 className="h-7 w-7 mx-auto mb-2 text-accent" aria-hidden="true" />
          {status === "todo" && severity === "all" ? "Aucune alerte à traiter." : "Aucune alerte ne correspond à ces filtres."}
        </div>
      ) : (
        <>
          <ul className={`${TABLE.wrap} divide-y divide-border/60`}>
            {pageRows.map((a) => (
              <li key={a.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ToneBadge tone={SEVERITY[a.severity]?.tone ?? "info"}>{SEVERITY[a.severity]?.label ?? a.severity}</ToneBadge>
                    <h3 className="text-sm font-semibold text-foreground">{a.title}</h3>
                    {a.status !== "open" && <ToneBadge tone={ALERT_STATUS[a.status].tone}>{ALERT_STATUS[a.status].label}</ToneBadge>}
                  </div>
                  <p className="text-xs text-foreground">{a.message}</p>
                  <p className="text-xs text-muted-foreground flex flex-wrap gap-x-3 gap-y-1">
                    {a.tenantId && a.tenantName && (
                      <Link href={`/admin/tenants/${a.tenantId}`} className="font-medium text-foreground hover:text-primary hover:underline">{a.tenantName}</Link>
                    )}
                    <span>Déclenchée le {formatDateTime(a.createdAt)}</span>
                    {a.resolvedAt && <span>Clôturée le {formatDateTime(a.resolvedAt)}</span>}
                  </p>
                </div>
                {a.status !== "resolved" && (
                  <div className="flex items-center gap-2 shrink-0">
                    {a.status === "open" && (
                      <Button size="sm" variant="outline" className="text-xs" disabled={busyId === a.id} onClick={() => change(a, "acknowledged")}>Prendre en charge</Button>
                    )}
                    <Button size="sm" className="text-xs" disabled={busyId === a.id} onClick={() => change(a, "resolved")}>Clôturer</Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {pager}
        </>
      )}
      {(status === "resolved" || status === "all") && total > alerts.length && (
        <p className="text-xs text-muted-foreground">Seules les alertes clôturées les plus récentes sont affichées ({formatNumber(total)} alertes au total).</p>
      )}
    </div>
  );
}

function AnnouncementTable({ announcements }: { announcements: AnnouncementItem[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);
  const { pageRows, pager } = usePagedRows(announcements, "", ["annonce", "annonces"]);

  const toggle = async (a: AnnouncementItem) => {
    setBusyId(a.id);
    try {
      const res = await toggleAnnouncementAction(a.id, !a.isActive);
      if (res.success) {
        toast.success(
          a.isActive ? "Annonce retirée" : "Annonce remise en ligne",
          a.isActive ? "Elle disparaît des postes à leur prochaine synchronisation." : "Elle s'affiche sur les postes à leur prochaine synchronisation.",
        );
        router.refresh();
      } else {
        toast.error("L'annonce n'a pas été modifiée", res.error);
      }
    } catch {
      toast.error("L'annonce n'a pas été modifiée", CONNECTION_ERROR);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className={TABLE.wrap}>
        <div className={TABLE.scroll}>
          <table className={TABLE.table}>
            <thead>
              <tr className={TABLE.head}>
                <th className={TABLE.th}>Annonce</th>
                <th className={TABLE.th}>Niveau</th>
                <th className={TABLE.th}>Destinataires</th>
                <th className={TABLE.th}>Période</th>
                <th className={TABLE.th}>État</th>
                <th className={TABLE.thRight}>Actions</th>
              </tr>
            </thead>
            <tbody className={TABLE.body}>
              {pageRows.map((a) => {
                const level = ANNOUNCEMENT_LEVELS[a.level] ?? ANNOUNCEMENT_LEVELS.info;
                const state = ANNOUNCEMENT_STATE[a.state];
                return (
                  <tr key={a.id} className={TABLE.row}>
                    <td className={`${TABLE.td} min-w-[240px] max-w-md`}>
                      <p className="font-semibold text-foreground break-words">{a.title}</p>
                      <p className="text-muted-foreground mt-0.5 break-words whitespace-pre-line">{a.body}</p>
                    </td>
                    <td className={TABLE.td}><ToneBadge tone={level.tone}>{level.label}</ToneBadge></td>
                    <td className={TABLE.td}>
                      {a.targetTenantId && a.targetTenantName ? (
                        <Link href={`/admin/tenants/${a.targetTenantId}`} className="text-foreground hover:text-primary hover:underline">{a.targetTenantName}</Link>
                      ) : (
                        "Toutes les entreprises"
                      )}
                    </td>
                    <td className={`${TABLE.td} text-muted-foreground whitespace-nowrap`}>
                      <div>Depuis le {formatDate(a.startsAt)}</div>
                      <div>{a.endsAt ? `Jusqu'au ${formatDate(a.endsAt)} inclus` : "Sans date de fin"}</div>
                    </td>
                    <td className={TABLE.td}><ToneBadge tone={state.tone}>{state.label}</ToneBadge></td>
                    <td className={TABLE.tdRight}>
                      {a.state === "ended" ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          className="text-xs h-7 px-2.5"
                          disabled={busyId === a.id}
                          aria-label={`${a.isActive ? "Retirer" : "Remettre en ligne"} l'annonce « ${a.title} »`}
                          onClick={() => toggle(a)}
                        >
                          {a.isActive ? "Retirer" : "Remettre en ligne"}
                        </Button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {announcements.length === 0 && <EmptyRow colSpan={6}>Aucune annonce. Créez la première avec « Nouvelle annonce ».</EmptyRow>}
            </tbody>
          </table>
        </div>
      </div>
      {announcements.length > 0 && pager}
    </div>
  );
}

function CreateAnnouncementPanel({ open, onOpenChange, tenants, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenants: AnnouncementsAndAlertsData["tenants"];
  onCreated: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  useEffect(() => {
    if (open) {
      setError(null);
      setTarget("");
    }
  }, [open]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await createAnnouncementAction(formData);
      if (!res.success) {
        setError(res.error || "La diffusion a échoué.");
        return;
      }
      toast.success("Annonce diffusée", "Elle s'affiche sur les postes à leur prochaine synchronisation (toutes les 5 minutes environ).");
      onCreated();
      onOpenChange(false);
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      icon={Send}
      title="Nouvelle annonce"
      description="Le message s'affiche en haut de l'application des entreprises choisies."
      onSubmit={submit}
      submitLabel={target ? "Diffuser à cette entreprise" : "Diffuser à toutes les entreprises"}
      busyLabel="Diffusion…"
      busy={busy}
    >
      <PanelField id="announcement-title" label="Titre" required>
        <Input id="announcement-title" name="title" required minLength={3} maxLength={120} autoFocus placeholder="Ex : maintenance ce samedi" className={FIELD_CLASS} />
      </PanelField>
      <PanelField id="announcement-body" label="Message" required>
        <textarea id="announcement-body" name="body" required minLength={5} maxLength={1000} rows={5} placeholder="Ex : la synchronisation sera coupée de 22 h à 23 h. Vous pouvez continuer à facturer pendant ce temps." className={TEXTAREA_CLASS} />
      </PanelField>
      <PanelField id="announcement-target" label="Destinataires">
        <select id="announcement-target" name="targetTenantId" value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD_CLASS}>
          <option value="">{tenants.length > 0 ? `Toutes les entreprises (${tenants.length})` : "Toutes les entreprises"}</option>
          {tenants.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </PanelField>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <PanelField id="announcement-level" label="Niveau">
          <select id="announcement-level" name="level" defaultValue="info" className={FIELD_CLASS}>
            {Object.entries(ANNOUNCEMENT_LEVELS).map(([value, l]) => <option key={value} value={value}>{l.label}</option>)}
          </select>
        </PanelField>
        <PanelField id="announcement-end" label="Dernier jour d'affichage" hint="Facultatif">
          <Input id="announcement-end" name="endsAt" type="date" min={localDay()} aria-describedby="announcement-end-hint" className={FIELD_CLASS} />
        </PanelField>
      </div>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
