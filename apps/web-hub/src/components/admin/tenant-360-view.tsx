"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle, ArrowLeft, Building2, CalendarPlus, CheckCircle2, CreditCard, FileText, KeyRound, Laptop, Loader2,
  Receipt, Save, ShieldAlert,
} from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Input } from "@workspace/ui/components/input";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@workspace/ui/components/tabs";
import { breakGlassAccessAction, releaseDeviceAction, updateTenantNotesAction, updateTenantPlanAction } from "@/app/admin/tenants/actions";
import { BreadcrumbLabel } from "@/components/admin/breadcrumb";
import { ExtendLicenceDialog } from "@/components/admin/extend-licence-dialog";
import { EmptyRow, RefreshButton } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { FIELD_CLASS, PanelError, PanelField, SidePanel, TEXTAREA_CLASS } from "@/components/admin/side-panel";
import { TenantStatusDialog } from "@/components/admin/tenant-status-dialog";
import { useToast } from "@/components/admin/toast-context";
import { TenantStateBadge, ToneBadge } from "@/components/admin/tone-badge";
import { MIN_REASON, MIN_SUPPORT_REASON } from "@/lib/constants";
import { formatDate, formatDateTime, formatDuration, formatFcfa, formatNumber, formatPlan, formatRelative, plural } from "@/lib/format";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { auditAction, deadlineText, DEVICE_STATUS, roleLabel } from "@/lib/labels";

export interface Tenant360PlanOption {
  id: string;
  name: string;
  priceXaf: number;
  billingPeriod: string;
  maxUsers?: number | null;
  maxDevices?: number | null;
}

const BREAK_GLASS_DURATIONS = [
  { minutes: 30, label: "30 minutes" },
  { minutes: 60, label: "1 heure" },
  { minutes: 120, label: "2 heures" },
  { minutes: 240, label: "4 heures" },
];

const CONNECTION_ERROR = "La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.";
const deviceLabel = (d: { deviceName: string | null; deviceId: string }) => d.deviceName || `Poste ${d.deviceId.slice(0, 8)}`;
/** Sans formule, ou formule sans limite : aucun quota n'est appliqué par la base. */
const usage = (used: number, max: number | null | undefined) => (typeof max === "number" ? `${used} sur ${max}` : `${used}, sans limite`);
const isFull = (used: number, max: number | null | undefined) => typeof max === "number" && used >= max;
/** Quota atteint : à surveiller (ambre). Quota dépassé, après un passage à une formule plus petite : anormal (rouge). */
const quotaColor = (used: number, max: number | null | undefined) =>
  !isFull(used, max) ? undefined : used > Number(max) ? "text-destructive" : "text-amber-700 dark:text-amber-400";

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-0.5 min-w-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground break-words">{children}</dd>
    </div>
  );
}

export function Tenant360View({ data, plans = [], activeBreakGlass = null }: {
  data: Tenant360Data;
  plans?: Tenant360PlanOption[];
  activeBreakGlass?: { id: string; expiresAt: string } | null;
}) {
  const { tenant, plan, users, devices, recentSyncRuns, finance, auditLogs, auditTotal } = data;
  const { licence } = tenant;
  const suspended = tenant.status === "suspended";

  // ADR-0105 : quotas de la formule. Le super-administrateur ne compte pas (comme le déclencheur Cloud).
  const activeUsersCount = users.filter((u) => u.isActive && u.role !== "superadmin").length;
  const deviceNames = new Map(devices.map((d) => [d.deviceId, deviceLabel(d)]));

  const [isStatusOpen, setIsStatusOpen] = useState(false);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [releaseTarget, setReleaseTarget] = useState<{ deviceId: string; label: string } | null>(null);
  const [isReleaseOpen, setIsReleaseOpen] = useState(false);

  return (
    <div className="space-y-6">
      <BreadcrumbLabel segment={tenant.id} label={tenant.name} />

      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 p-6 rounded-2xl bg-card border border-border shadow-xs">
        <div className="space-y-2 min-w-0">
          <Link href="/admin/tenants" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Toutes les entreprises
          </Link>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground flex items-center gap-2.5 min-w-0">
              <Building2 className="h-6 w-6 text-primary shrink-0" aria-hidden="true" />
              <span className="break-words min-w-0">{tenant.name}</span>
            </h1>
            <TenantStateBadge state={licence.state} />
          </div>
          <p className="text-sm text-muted-foreground">
            {[tenant.country, plan ? `Formule ${plan.name}` : "Sans formule", `créée le ${formatDate(tenant.createdAt)}`].filter(Boolean).join(" · ")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <RefreshButton />
          <Button size="sm" variant={suspended ? "default" : "outline"} className={`text-xs ${suspended ? "" : "text-destructive hover:text-destructive hover:bg-destructive/10"}`} onClick={() => setIsStatusOpen(true)}>
            {suspended ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />}
            {suspended ? "Réactiver" : "Suspendre"}
          </Button>
          {activeBreakGlass ? (
            <Button asChild size="sm" className="text-xs bg-amber-700 hover:bg-amber-800 text-white">
              <Link href={`/admin/tenants/${tenant.id}/support`}>
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                Consulter les documents
              </Link>
            </Button>
          ) : (
            <Button size="sm" className="text-xs bg-amber-700 hover:bg-amber-800 text-white" onClick={() => setIsSupportOpen(true)}>
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              Accès support
            </Button>
          )}
        </div>
      </div>

      {suspended && (
        <Notice tone="danger" title="Entreprise suspendue : ses postes sont en consultation seule">
          Motif : « {tenant.suspendedReason || "non précisé"} »{tenant.suspendedAt && `, le ${formatDateTime(tenant.suspendedAt)}`}. Ses données restent en place.
        </Notice>
      )}
      {(licence.state === "expired" || licence.state === "grace") && (
        <Notice
          tone={licence.state === "expired" ? "danger" : "warning"}
          title={licence.state === "expired" ? "Licence échue : ses postes sont en consultation seule" : "Licence échue : période de grâce de 7 jours en cours"}
          action={<Button size="sm" variant="outline" className="text-xs" onClick={() => setIsExtendOpen(true)}>Prolonger la licence</Button>}
        >
          {licence.deadline ? `Échéance du ${formatDate(licence.deadline)}. ` : ""}
          {licence.state === "expired" ? "Prolongez la licence pour rendre l'accès." : "Sans prolongation, ses postes passeront en consultation seule."}
        </Notice>
      )}

      <Tabs defaultValue="overview" className="space-y-4">
        <div className="overflow-x-auto pb-1">
          <TabsList className="bg-secondary/50 border border-border p-1 rounded-xl">
            {[
              ["overview", "Contrat"],
              ["users", `Utilisateurs (${users.length})`],
              ["fleet", `Postes (${devices.length})`],
              ["finance", "Finance"],
              ["audit", `Journal d'audit (${auditTotal})`],
            ].map(([value, label]) => (
              <TabsTrigger key={value} value={value} className="text-xs">{label}</TabsTrigger>
            ))}
          </TabsList>
        </div>

        <TabsContent value="overview">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
            <div className="lg:col-span-2 space-y-6">
              <Card className="gap-4 shadow-xs">
                <CardHeader>
                  <CardTitle className="text-base font-bold">Identité et contrat</CardTitle>
                </CardHeader>
                <CardContent>
                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <Fact label="Raison sociale">{tenant.name}</Fact>
                    <Fact label="Pays">{tenant.country || "Non renseigné"}</Fact>
                    <Fact label="Formule">{plan ? formatPlan(plan.name, plan.priceXaf, plan.billingPeriod) : "Aucune formule attribuée"}</Fact>
                    <Fact label={licence.state === "trial" ? "Fin de l'essai" : "Échéance de la licence"}>
                      {licence.deadline ? `${formatDate(licence.deadline)} (${deadlineText(licence).toLowerCase()})` : deadlineText(licence)}
                    </Fact>
                    <Fact label="Utilisateurs actifs">
                      <span className={quotaColor(activeUsersCount, plan?.maxUsers)}>{usage(activeUsersCount, plan?.maxUsers)}</span>
                    </Fact>
                    <Fact label="Postes">
                      <span className={quotaColor(devices.length, plan?.maxDevices)}>{usage(devices.length, plan?.maxDevices)}</span>
                    </Fact>
                    <Fact label="Identifiant">
                      <span className="font-mono text-[11px] font-normal text-muted-foreground break-all">{tenant.id}</span>
                    </Fact>
                  </dl>
                </CardContent>
              </Card>

              <Card className="gap-4 shadow-xs">
                <CardHeader>
                  <CardTitle className="text-base font-bold">Formule et licence</CardTitle>
                  <CardDescription className="text-xs">Chaque changement est inscrit dans le journal d&apos;audit.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-5 text-xs">
                  <PlanForm tenantId={tenant.id} plan={plan} plans={plans} usersCount={activeUsersCount} devicesCount={devices.length} isTrial={tenant.status === "trial"} />
                  <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                    <p className="text-muted-foreground">
                      {licence.deadline ? `Échéance le ${formatDate(licence.deadline)}.` : "Aucune échéance : l'accès n'est jamais coupé automatiquement."}
                    </p>
                    <Button type="button" size="sm" variant="outline" className="text-xs" onClick={() => setIsExtendOpen(true)}>
                      <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                      {licence.deadline ? "Prolonger la licence" : "Fixer une échéance"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </div>

            <NotesCard tenantId={tenant.id} saved={tenant.notes || ""} />
          </div>
        </TabsContent>

        <TabsContent value="users" className="space-y-3">
          <QuotaLine color={quotaColor(activeUsersCount, plan?.maxUsers)} fullText="Quota atteint : tout nouvel utilisateur actif est refusé.">
            Utilisateurs actifs : <strong className="text-foreground">{usage(activeUsersCount, plan?.maxUsers)}</strong>.
          </QuotaLine>
          <div className={TABLE.wrap}>
            <div className={TABLE.scroll}>
              <table className={TABLE.table}>
                <thead>
                  <tr className={TABLE.head}>
                    <th className={TABLE.th}>Nom</th>
                    <th className={TABLE.th}>E-mail</th>
                    <th className={TABLE.th}>Rôle</th>
                    <th className={TABLE.th}>État</th>
                    <th className={TABLE.th}>Créé le</th>
                  </tr>
                </thead>
                <tbody className={TABLE.body}>
                  {users.map((u) => (
                    <tr key={u.id} className={TABLE.row}>
                      <td className={`${TABLE.td} font-medium text-foreground`}>{u.fullName || "Nom non renseigné"}</td>
                      <td className={`${TABLE.td} text-muted-foreground`}>{u.email || "—"}</td>
                      <td className={TABLE.td}>{roleLabel(u.role)}</td>
                      <td className={TABLE.td}><ToneBadge tone={u.isActive ? "success" : "neutral"}>{u.isActive ? "Actif" : "Désactivé"}</ToneBadge></td>
                      <td className={`${TABLE.td} text-muted-foreground tabular-nums`}>{formatDate(u.createdAt)}</td>
                    </tr>
                  ))}
                  {users.length === 0 && <EmptyRow colSpan={5}>Aucun utilisateur : ils apparaissent dès la première synchronisation d&apos;un poste.</EmptyRow>}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="fleet" className="space-y-6">
          <div className="space-y-3">
            <QuotaLine color={quotaColor(devices.length, plan?.maxDevices)} fullText="Quota atteint : un nouveau poste ne pourra pas se synchroniser.">
              Postes enregistrés : <strong className="text-foreground">{usage(devices.length, plan?.maxDevices)}</strong>.
            </QuotaLine>
            <div className={TABLE.wrap}>
              <div className={TABLE.scroll}>
                <table className={TABLE.table}>
                  <thead>
                    <tr className={TABLE.head}>
                      <th className={TABLE.th}>Poste</th>
                      <th className={TABLE.th}>Système et version</th>
                      <th className={TABLE.th}>Vu pour la dernière fois</th>
                      <th className={TABLE.th}>Dernière synchronisation</th>
                      <th className={TABLE.th}>État</th>
                      <th className={TABLE.thRight}>Actions</th>
                    </tr>
                  </thead>
                  <tbody className={TABLE.body}>
                    {devices.map((d) => {
                      const status = DEVICE_STATUS[d.lastStatus] ?? DEVICE_STATUS.pending;
                      return (
                        <tr key={d.deviceId} className={TABLE.row}>
                          <td className={`${TABLE.td} font-medium text-foreground`}>
                            <span className="inline-flex items-center gap-2">
                              <Laptop className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                              {deviceLabel(d)}
                            </span>
                          </td>
                          <td className={`${TABLE.td} text-muted-foreground`}>{[d.os, d.appVersion && `version ${d.appVersion}`].filter(Boolean).join(", ") || "Non communiqué"}</td>
                          <td className={`${TABLE.td} text-muted-foreground`} title={formatDateTime(d.lastSeenAt)}>{formatRelative(d.lastSeenAt)}</td>
                          <td className={`${TABLE.td} text-muted-foreground`} title={d.lastSyncAt ? formatDateTime(d.lastSyncAt) : undefined}>{d.lastSyncAt ? formatRelative(d.lastSyncAt) : "Jamais"}</td>
                          <td className={TABLE.td}><ToneBadge tone={status.tone}>{status.label}</ToneBadge></td>
                          <td className={TABLE.tdRight}>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-7 text-xs"
                              aria-label={`Libérer le poste ${deviceLabel(d)}`}
                              onClick={() => {
                                setReleaseTarget({ deviceId: d.deviceId, label: deviceLabel(d) });
                                setIsReleaseOpen(true);
                              }}
                            >
                              Libérer
                            </Button>
                          </td>
                        </tr>
                      );
                    })}
                    {devices.length === 0 && <EmptyRow colSpan={6}>Aucun poste relié pour le moment.</EmptyRow>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-bold text-foreground">Dernières synchronisations</h2>
            <div className={TABLE.wrap}>
              <div className={TABLE.scroll}>
                <table className={TABLE.table}>
                  <thead>
                    <tr className={TABLE.head}>
                      <th className={TABLE.th}>Date</th>
                      <th className={TABLE.th}>Poste</th>
                      <th className={TABLE.thRight}>Envoyés</th>
                      <th className={TABLE.thRight}>Reçus</th>
                      <th className={TABLE.thRight}>Durée</th>
                      <th className={TABLE.th}>Résultat</th>
                    </tr>
                  </thead>
                  <tbody className={TABLE.body}>
                    {recentSyncRuns.map((r) => (
                      <tr key={r.id} className={TABLE.row}>
                        <td className={`${TABLE.td} text-muted-foreground tabular-nums`}>{formatDateTime(r.createdAt)}</td>
                        <td className={`${TABLE.td} text-foreground`}>{deviceNames.get(r.deviceId) ?? "Poste libéré"}</td>
                        <td className={TABLE.tdRight}>{formatNumber(r.pushed)}</td>
                        <td className={TABLE.tdRight}>{formatNumber(r.pulled)}</td>
                        <td className={TABLE.tdRight}>{formatDuration(r.durationMs)}</td>
                        <td className={TABLE.td}>
                          <ToneBadge tone={r.errorCount > 0 ? "danger" : "success"}>{r.errorCount > 0 ? plural(r.errorCount, "erreur") : "Réussie"}</ToneBadge>
                        </td>
                      </tr>
                    ))}
                    {recentSyncRuns.length === 0 && <EmptyRow colSpan={6}>Aucune synchronisation enregistrée.</EmptyRow>}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="finance" className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <KpiCard title="Facturé" value={formatFcfa(finance.totalRevenueXaf)} variant="indigo" icon={<Receipt className="h-4 w-4" aria-hidden="true" />} description={plural(finance.invoicesCount, "facture émise", "factures émises")} />
            <KpiCard title="Encaissé" value={formatFcfa(finance.totalPaidXaf)} variant="emerald" icon={<CreditCard className="h-4 w-4" aria-hidden="true" />} description="Règlements de ces factures" />
            <KpiCard
              title="Reste dû"
              value={formatFcfa(finance.pendingXaf)}
              variant={finance.overdueCount > 0 ? "amber" : "default"}
              icon={<AlertCircle className="h-4 w-4" aria-hidden="true" />}
              description={finance.overdueCount > 0 ? `Dont ${formatFcfa(finance.overdueXaf)} en retard (${plural(finance.overdueCount, "facture")})` : "Aucune facture en retard"}
            />
            <KpiCard title="Devis émis" value={formatNumber(finance.quotesCount)} icon={<FileText className="h-4 w-4" aria-hidden="true" />} description="Brouillons exclus" />
          </div>
          <p className="text-xs text-muted-foreground">
            Calculé sur les documents déjà synchronisés : brouillons et factures annulées exclus, avoirs déduits. Pour lire un document, ouvrez un accès support.
          </p>
        </TabsContent>

        <TabsContent value="audit" className="space-y-3">
          <p className="text-xs text-muted-foreground">
            {auditTotal > auditLogs.length ? `${auditLogs.length} dernières actions sur ${formatNumber(auditTotal)}. ` : ""}
            Actions faites par les super-administrateurs sur cette entreprise.
          </p>
          <ul className="space-y-2">
            {auditLogs.map((log) => (
              <li key={log.id} className="flex flex-col sm:flex-row sm:items-start justify-between gap-1 sm:gap-4 p-3 rounded-xl bg-card border border-border text-xs">
                <div className="space-y-1 min-w-0">
                  <div>
                    <span className="font-semibold text-foreground">{auditAction(log.action).label}</span>
                    <span className="text-muted-foreground"> par {log.actorEmail || "un compte supprimé"}</span>
                  </div>
                  {log.reason && <p className="text-muted-foreground break-words">Motif : « {log.reason} »</p>}
                </div>
                <time dateTime={log.createdAt} className="text-muted-foreground tabular-nums shrink-0">{formatDateTime(log.createdAt)}</time>
              </li>
            ))}
          </ul>
          {auditLogs.length === 0 && <p className="py-12 text-center text-xs text-muted-foreground">Aucune action enregistrée sur cette entreprise.</p>}
        </TabsContent>
      </Tabs>

      <TenantStatusDialog tenant={tenant} open={isStatusOpen} onOpenChange={setIsStatusOpen} />
      <ExtendLicenceDialog
        tenant={{ id: tenant.id, name: tenant.name, state: licence.state, deadline: licence.deadline }}
        open={isExtendOpen}
        onOpenChange={setIsExtendOpen}
      />
      <SupportAccessDialog tenantId={tenant.id} tenantName={tenant.name} open={isSupportOpen} onOpenChange={setIsSupportOpen} />
      <ReleaseDeviceDialog tenantId={tenant.id} device={releaseTarget} open={isReleaseOpen} onOpenChange={setIsReleaseOpen} />
    </div>
  );
}

function Notice({ tone, title, action, children }: { tone: "danger" | "warning"; title: string; action?: ReactNode; children: ReactNode }) {
  const color = tone === "danger" ? "bg-destructive/10 border-destructive/20 text-destructive" : "bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-400";
  return (
    <div className={`rounded-2xl border p-4 flex flex-wrap items-start gap-3 text-xs ${color}`}>
      <ShieldAlert className="h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="space-y-1 flex-1 min-w-[200px]">
        <p className="font-semibold">{title}</p>
        <p className="text-foreground">{children}</p>
      </div>
      {action}
    </div>
  );
}

function QuotaLine({ color, fullText, children }: { color?: string; fullText: string; children: ReactNode }) {
  return (
    <p className="text-xs text-muted-foreground">
      {children} {color && <span className={`font-medium ${color}`}>{fullText}</span>}
    </p>
  );
}

function PlanForm({ tenantId, plan, plans, usersCount, devicesCount, isTrial }: {
  tenantId: string;
  plan: Tenant360Data["plan"];
  plans: Tenant360PlanOption[];
  usersCount: number;
  devicesCount: number;
  isTrial: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [selected, setSelected] = useState(plan?.id ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setSelected(plan?.id ?? ""), [plan?.id]);
  const target = plans.find((p) => p.id === selected);
  const changed = !!target && target.id !== plan?.id;
  // La formule actuelle peut avoir été retirée du catalogue : sans elle, la liste affichait une autre formule.
  const retired = plan && !plans.some((p) => p.id === plan.id);
  const over: string[] = [];
  if (changed && typeof target.maxUsers === "number" && usersCount > target.maxUsers) over.push(`${plural(usersCount, "utilisateur actif", "utilisateurs actifs")} pour ${target.maxUsers} autorisés`);
  if (changed && typeof target.maxDevices === "number" && devicesCount > target.maxDevices) over.push(`${plural(devicesCount, "poste")} pour ${target.maxDevices} autorisés`);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateTenantPlanAction({ tenantId, planId: target.id });
      if (!res.success) {
        setError(res.error || "Le changement de formule a échoué.");
        return;
      }
      toast.success("Formule modifiée", res.message);
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-2">
      <PanelField id="tenant-plan" label="Formule">
        <div className="flex flex-wrap items-center gap-2">
          <select id="tenant-plan" value={selected} onChange={(e) => setSelected(e.target.value)} disabled={plans.length === 0 || busy} className={`${FIELD_CLASS} sm:w-auto sm:min-w-72`}>
            {!plan && <option value="">Aucune formule attribuée</option>}
            {retired && <option value={plan.id}>{plan.name} (retirée du catalogue)</option>}
            {plans.map((p) => <option key={p.id} value={p.id}>{formatPlan(p.name, p.priceXaf, p.billingPeriod)}</option>)}
          </select>
          <Button type="submit" size="sm" className="text-xs" disabled={busy || !changed}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Appliquer la formule
          </Button>
        </div>
      </PanelField>
      {changed && isTrial && target.priceXaf > 0 && (
        <p role="status" className="text-muted-foreground">L&apos;entreprise passera de l&apos;essai à cliente ; son échéance est conservée.</p>
      )}
      {over.length > 0 && (
        <p role="status" className="text-amber-700 dark:text-amber-400">
          Cette formule est déjà dépassée ({over.join(" ; ")}) : l&apos;existant est conservé, mais tout ajout sera refusé.
        </p>
      )}
      {plans.length === 0 && (
        <p className="text-muted-foreground">
          Aucune formule au catalogue. <Link href="/admin/licences?new=1" className="text-primary hover:underline">Créer une formule</Link>
        </p>
      )}
      <PanelError>{error}</PanelError>
    </form>
  );
}

function NotesCard({ tenantId, saved }: { tenantId: string; saved: string }) {
  const router = useRouter();
  const toast = useToast();
  const [notes, setNotes] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => setNotes(saved), [saved]);
  const changed = notes.trim() !== saved.trim();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateTenantNotesAction({ tenantId, notes });
      if (!res.success) {
        setError(res.error || "L'enregistrement des notes a échoué.");
        return;
      }
      toast.success("Notes enregistrées");
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="gap-4 shadow-xs">
      <CardHeader>
        <CardTitle className="text-base font-bold"><label htmlFor="tenant-notes-edit">Notes internes</label></CardTitle>
        <CardDescription className="text-xs">Visibles seulement dans le Hub, jamais par l&apos;entreprise.</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={submit} className="space-y-3">
          <textarea id="tenant-notes-edit" rows={8} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Contact, contexte commercial, particularités…" className={TEXTAREA_CLASS} />
          <PanelError>{error}</PanelError>
          <div className="flex items-center justify-between gap-3">
            <span role="status" className="text-xs text-muted-foreground">{changed ? "Modifications non enregistrées" : ""}</span>
            <Button type="submit" size="sm" variant="outline" className="text-xs" disabled={busy || !changed}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Save className="h-3.5 w-3.5" aria-hidden="true" />}
              Enregistrer
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function SupportAccessDialog({ tenantId, tenantName, open, onOpenChange }: { tenantId: string; tenantName: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [minutes, setMinutes] = useState(60);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setReason("");
      setMinutes(60);
      setError(null);
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await breakGlassAccessAction({ tenantId, reason, minutes });
      if (!res.success) {
        setError(res.error || "L'ouverture de l'accès a échoué.");
        return;
      }
      onOpenChange(false);
      router.push(`/admin/tenants/${tenantId}/support`);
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
      icon={KeyRound}
      tone="warning"
      title="Ouvrir un accès support (bris de glace)"
      description={`Lecture seule des factures, devis et clients de ${tenantName}, pour une durée limitée.`}
      onSubmit={submit}
      submitLabel="Ouvrir l'accès"
      busyLabel="Ouverture…"
      submitDisabled={reason.trim().length < MIN_SUPPORT_REASON}
      busy={busy}
    >
      <p className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-foreground">
        Ces données appartiennent à l&apos;entreprise. Chaque liste et chaque document consultés sont inscrits dans le journal d&apos;audit, avec votre compte et l&apos;heure.
      </p>
      <PanelField id="support-reason" label="Motif" required hint={`${MIN_SUPPORT_REASON} caractères au moins : numéro de ticket, demande du client ou incident.`}>
        <Input id="support-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} aria-describedby="support-reason-hint" placeholder="Ex : ticket 9281, écart de TVA signalé par le client" className={FIELD_CLASS} />
      </PanelField>
      <PanelField id="support-duration" label="Durée" hint="L'accès se ferme seul à l'échéance. Vous pouvez le fermer avant depuis le bandeau.">
        <select id="support-duration" value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-describedby="support-duration-hint" className={FIELD_CLASS}>
          {BREAK_GLASS_DURATIONS.map((d) => <option key={d.minutes} value={d.minutes}>{d.label}</option>)}
        </select>
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}

function ReleaseDeviceDialog({ tenantId, device, open, onOpenChange }: { tenantId: string; device: { deviceId: string; label: string } | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setReason("");
      setError(null);
    }
  }, [open, device?.deviceId]);

  const submit = async () => {
    if (!device) return;
    setBusy(true);
    setError(null);
    try {
      const res = await releaseDeviceAction({ tenantId, deviceId: device.deviceId, reason });
      if (!res.success) {
        setError(res.error || "La libération du poste a échoué.");
        return;
      }
      toast.success(`Poste « ${device.label} » libéré`, "Sa place est rendue à la formule.");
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
      open={open && !!device}
      onOpenChange={onOpenChange}
      icon={Laptop}
      tone="danger"
      title={`Libérer le poste « ${device?.label ?? ""} »`}
      description="La place est rendue à la formule. Si ce poste se synchronise de nouveau, il devra reprendre une place et sera refusé si le quota est atteint."
      onSubmit={submit}
      submitLabel="Libérer le poste"
      submitTone="danger"
      busyLabel="Libération…"
      submitDisabled={reason.trim().length < MIN_REASON}
      busy={busy}
    >
      <PanelField id="release-reason" label="Motif" required hint={`${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit.`}>
        <Input id="release-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} aria-describedby="release-reason-hint" placeholder="Ex : poste remplacé, ordinateur volé" className={FIELD_CLASS} />
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
