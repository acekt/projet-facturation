"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarPlus, CreditCard, Laptop, Layers, Plus, Repeat, Users } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { KpiCard } from "@workspace/ui/components/kpi-card";
import { ExtendLicenceDialog } from "@/components/admin/extend-licence-dialog";
import { EmptyRow, RefreshButton, usePagedRows } from "@/components/admin/list-controls";
import { TABLE } from "@/components/admin/table-classes";
import { HubPageHeader } from "@/components/admin/page-header";
import { FIELD_CLASS, PanelError, PanelField, SidePanel, TEXTAREA_CLASS } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { TenantStateBadge, ToneBadge } from "@/components/admin/tone-badge";
import { BILLING_PERIOD_LABELS, formatDate, formatFcfa, formatNumber, formatPlanPrice, plural } from "@/lib/format";
import { createPlanAction, type ExpiringTenantLicense, type PlansAndLicencesData } from "@/lib/kpi/licenceActions";
import { deadlineText } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";

const quota = (max: number | null, one: string, many: string) => (max === null ? `${many.charAt(0).toUpperCase()}${many.slice(1)} sans limite` : `Jusqu'à ${plural(max, one, many)}`);

export function LicencesManagementView({ initialData }: { initialData: PlansAndLicencesData }) {
  // Audit 27/12 : lire les props, pas un état figé au premier rendu — sinon router.refresh() (après une action
  // ou « Actualiser ») recevait les nouvelles données du serveur sans jamais les afficher.
  const { summary, plans, expiringLicenses } = initialData;
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toExtend, setToExtend] = useState<ExpiringTenantLicense | null>(null);
  const [isExtendOpen, setIsExtendOpen] = useState(false);
  useUrlAction("new", () => setIsCreateOpen(true));
  const { pageRows, pager } = usePagedRows(expiringLicenses, "", ["licence", "licences"]);
  const overdue = expiringLicenses.filter((l) => l.daysRemaining < 0).length;

  return (
    <div className="space-y-6">
      <HubPageHeader icon={CreditCard} title="Formules et licences" description="Prix et quotas des formules, et licences à renouveler.">
        <RefreshButton />
        <Button size="sm" className="text-xs" onClick={() => setIsCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Nouvelle formule
        </Button>
      </HubPageHeader>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <KpiCard title="Formules proposées" value={formatNumber(summary.totalPlans)} variant="indigo" icon={<Layers className="h-4 w-4" aria-hidden="true" />} description="Formules actives du catalogue" />
        <KpiCard title="Entreprises en service" value={formatNumber(summary.activeSubscribers)} variant="emerald" icon={<Users className="h-4 w-4" aria-hidden="true" />} description="Clientes, à l'essai ou en période de grâce" />
        <KpiCard
          title="Licences à renouveler"
          value={formatNumber(summary.expiringCount)}
          variant={overdue > 0 ? "rose" : summary.expiringCount > 0 ? "amber" : "default"}
          icon={<CalendarClock className="h-4 w-4" aria-hidden="true" />}
          description={overdue > 0 ? `Dans les 30 jours, dont ${plural(overdue, "déjà échue", "déjà échues")}` : "Échéance dans les 30 jours"}
        />
        <KpiCard title="Abonnements Facturier par mois" value={formatFcfa(summary.mrrTotalXaf)} variant="blue" icon={<Repeat className="h-4 w-4" aria-hidden="true" />} description="Entreprises clientes en cours ; essais exclus, formules annuelles ramenées au mois" />
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-bold text-foreground">Formules</h2>
        {plans.length === 0 ? (
          <p className="rounded-2xl border border-border bg-card py-12 text-center text-xs text-muted-foreground">Aucune formule. Créez la première avec « Nouvelle formule ».</p>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
            {plans.map((p) => (
              <li key={p.id} className="p-5 rounded-2xl bg-card border border-border shadow-xs flex flex-col gap-4">
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-base font-bold text-foreground break-words min-w-0">{p.name}</h3>
                    {!p.isActive && <ToneBadge tone="neutral">Retirée</ToneBadge>}
                  </div>
                  <p className="text-xs text-muted-foreground">{p.description || "Sans description"}</p>
                </div>
                <p className="text-xl font-bold text-foreground tabular-nums">{formatPlanPrice(p.priceXaf, p.billingPeriod)}</p>
                <ul className="space-y-2 text-xs text-foreground">
                  <li className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                    {quota(p.maxUsers, "utilisateur", "utilisateurs")}
                  </li>
                  <li className="flex items-center gap-2">
                    <Laptop className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
                    {quota(p.maxDevices, "poste", "postes")}
                  </li>
                </ul>
                <dl className="mt-auto pt-3 border-t border-border text-xs grid grid-cols-[1fr_auto] gap-y-1">
                  <dt className="text-muted-foreground">Entreprises en service</dt>
                  <dd className="text-right font-semibold tabular-nums">{p.subscribersCount}</dd>
                  <dt className="text-muted-foreground">Revenu mensuel</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatFcfa(p.monthlyRevenueXaf)}</dd>
                </dl>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-foreground">Licences à renouveler</h2>
          <p className="text-xs text-muted-foreground">Essais compris : échéance dans les 30 jours ou déjà passée</p>
        </div>
        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Statut</th>
                  <th className={TABLE.th}>Formule</th>
                  <th className={TABLE.th}>Échéance</th>
                  <th className={TABLE.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {pageRows.map((l) => (
                  <tr key={l.tenantId} className={TABLE.row}>
                    <td className={TABLE.td}>
                      <Link href={`/admin/tenants/${l.tenantId}`} className="font-semibold text-foreground hover:text-primary hover:underline">{l.tenantName}</Link>
                    </td>
                    <td className={TABLE.td}><TenantStateBadge state={l.state} /></td>
                    <td className={`${TABLE.td} text-muted-foreground`}>{l.planName}</td>
                    <td className={TABLE.td}>
                      <div className="text-foreground tabular-nums">{formatDate(l.licenseExpiresAt)}</div>
                      <div className={l.daysRemaining <= 7 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground"}>{deadlineText({ daysLeft: l.daysRemaining, state: l.state })}</div>
                    </td>
                    <td className={TABLE.tdRight}>
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-xs h-7 px-2.5"
                        aria-label={`Prolonger la licence de ${l.tenantName}`}
                        onClick={() => {
                          setToExtend(l);
                          setIsExtendOpen(true);
                        }}
                      >
                        <CalendarPlus className="h-3 w-3" aria-hidden="true" />
                        Prolonger
                      </Button>
                    </td>
                  </tr>
                ))}
                {expiringLicenses.length === 0 && <EmptyRow colSpan={5}>Aucune licence n&apos;arrive à échéance dans les 30 jours.</EmptyRow>}
              </tbody>
            </table>
          </div>
        </div>
        {expiringLicenses.length > 0 && pager}
      </section>

      <ExtendLicenceDialog
        tenant={toExtend && { id: toExtend.tenantId, name: toExtend.tenantName, state: toExtend.state, deadline: toExtend.licenseExpiresAt }}
        open={isExtendOpen}
        onOpenChange={setIsExtendOpen}
      />
      <CreatePlanPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} />
    </div>
  );
}

function CreatePlanPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await createPlanAction(formData);
      if (!res.success) {
        setError(res.error || "La création de la formule a échoué.");
        return;
      }
      toast.success(`Formule « ${String(formData.get("name") || "").trim()} » créée`, "Elle peut être attribuée depuis la fiche d'une entreprise.");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError("La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open}
      onOpenChange={onOpenChange}
      icon={Plus}
      title="Nouvelle formule"
      description="Les quotas sont appliqués : au-delà, un nouvel utilisateur ou un nouveau poste est refusé."
      onSubmit={submit}
      submitLabel="Créer la formule"
      busyLabel="Création…"
      busy={busy}
    >
      <PanelField id="plan-name" label="Nom" required>
        <Input id="plan-name" name="name" required minLength={3} maxLength={80} autoFocus placeholder="Ex : Croissance" className={FIELD_CLASS} />
      </PanelField>
      <PanelField id="plan-code" label="Code" required hint="Identifiant interne, non modifiable : lettres sans accent, chiffres, « - » et « _ ».">
        <Input id="plan-code" name="code" required minLength={3} maxLength={40} pattern="[A-Za-z0-9_\-]+" title="Lettres sans accent, chiffres, « - » et « _ »" aria-describedby="plan-code-hint" autoComplete="off" placeholder="Ex : croissance" className={FIELD_CLASS} />
      </PanelField>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <PanelField id="plan-price" label="Prix (FCFA)" required hint="0 pour une formule gratuite">
          <Input id="plan-price" name="priceXaf" type="number" inputMode="numeric" required min={0} step={1} defaultValue={25000} aria-describedby="plan-price-hint" className={FIELD_CLASS} />
        </PanelField>
        <PanelField id="plan-period" label="Périodicité">
          <select id="plan-period" name="billingPeriod" defaultValue="monthly" className={FIELD_CLASS}>
            {Object.entries(BILLING_PERIOD_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </PanelField>
        <PanelField id="plan-users" label="Utilisateurs autorisés" required>
          <Input id="plan-users" name="maxUsers" type="number" inputMode="numeric" required min={1} step={1} defaultValue={5} className={FIELD_CLASS} />
        </PanelField>
        <PanelField id="plan-devices" label="Postes autorisés" required>
          <Input id="plan-devices" name="maxDevices" type="number" inputMode="numeric" required min={1} step={1} defaultValue={3} className={FIELD_CLASS} />
        </PanelField>
      </div>
      <PanelField id="plan-description" label="Description">
        <textarea id="plan-description" name="description" rows={3} maxLength={300} placeholder="À qui s'adresse cette formule" className={TEXTAREA_CLASS} />
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
