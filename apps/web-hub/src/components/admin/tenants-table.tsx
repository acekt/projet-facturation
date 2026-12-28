"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Building2, Plus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { createTenantAction } from "@/app/admin/tenants/actions";
import { EmptyRow, ExportButton, FilterChips, RefreshButton, SearchField, usePagedRows } from "@/components/admin/list-controls";
import { HubPageHeader } from "@/components/admin/page-header";
import { TABLE } from "@/components/admin/table-classes";
import { matchesSearch } from "@/lib/search";
import { FIELD_CLASS, PanelError, PanelField, SidePanel, TEXTAREA_CLASS } from "@/components/admin/side-panel";
import { TenantStatusDialog } from "@/components/admin/tenant-status-dialog";
import { useToast } from "@/components/admin/toast-context";
import { TenantStateBadge } from "@/components/admin/tone-badge";
import { EXTENSION_DAYS, TRIAL_DAYS } from "@/lib/constants";
import { downloadCsv, formatDate, formatPlanPrice } from "@/lib/format";
import type { TenantState } from "@/lib/kpi/rules";
import type { TenantListItem } from "@/lib/kpi/tenant360";
import { deadlineText, TENANT_STATE } from "@/lib/labels";
import { useUrlAction } from "@/lib/use-url-action";

const STATES: TenantState[] = ["active", "trial", "grace", "expired", "suspended"];

export interface TenantPlanOption {
  id: string;
  name: string;
  isTrial?: boolean;
}

export function TenantsTable({ initialTenants, plans = [] }: { initialTenants: TenantListItem[]; plans?: TenantPlanOption[] }) {
  const [search, setSearch] = useState("");
  const [stateFilter, setStateFilter] = useState<TenantState | "all">("all");
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [toggled, setToggled] = useState<TenantListItem | null>(null);
  const [isStatusOpen, setIsStatusOpen] = useState(false);

  useUrlAction("new", () => setIsCreateOpen(true));
  useUrlAction("state", (value) => {
    if ((STATES as string[]).includes(value)) setStateFilter(value as TenantState);
  });

  const counts = useMemo(() => {
    const c: Record<TenantState, number> = { active: 0, trial: 0, grace: 0, expired: 0, suspended: 0 };
    for (const t of initialTenants) c[t.licence.state] += 1;
    return c;
  }, [initialTenants]);

  const rows = initialTenants.filter(
    (t) => (stateFilter === "all" || t.licence.state === stateFilter) && matchesSearch([t.name, t.country, t.planName, t.id], search),
  );

  const { pageRows, pager } = usePagedRows(rows, `${stateFilter}|${search}`, ["entreprise", "entreprises"]);

  const exportCsv = () =>
    downloadCsv(
      "entreprises",
      ["Identifiant", "Entreprise", "Statut", "Échéance", "Formule", "Prix FCFA", "Pays", "Postes", "Utilisateurs actifs", "Créée le"],
      rows.map((t) => [
        t.id, t.name, TENANT_STATE[t.licence.state].label, t.licence.deadline ? formatDate(t.licence.deadline) : "",
        t.planName ?? "Sans formule", t.priceXaf, t.country ?? "", t.devicesCount, t.usersCount, formatDate(t.createdAt),
      ]),
    );

  return (
    <div className="space-y-6">
      <HubPageHeader
        icon={Building2}
        title="Entreprises"
        description="Statut, échéance et formule de chaque entreprise cliente. Suspendre une entreprise met ses postes en consultation seule."
      >
        <RefreshButton />
        <ExportButton onClick={exportCsv} disabled={rows.length === 0} />
        <Button size="sm" className="text-xs" onClick={() => setIsCreateOpen(true)}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Nouvelle entreprise
        </Button>
      </HubPageHeader>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchField value={search} onChange={setSearch} placeholder="Nom, pays ou formule…" />
          <FilterChips
            label="Filtrer par statut"
            value={stateFilter}
            onChange={setStateFilter}
            options={[
              { value: "all", label: "Toutes", count: initialTenants.length },
              ...STATES.map((s) => ({ value: s, label: TENANT_STATE[s].plural, count: counts[s] })),
            ]}
          />
        </div>

        <div className={TABLE.wrap}>
          <div className={TABLE.scroll}>
            <table className={TABLE.table}>
              <thead>
                <tr className={TABLE.head}>
                  <th className={TABLE.th}>Entreprise</th>
                  <th className={TABLE.th}>Statut</th>
                  <th className={TABLE.th}>Échéance</th>
                  <th className={TABLE.th}>Formule</th>
                  <th className={TABLE.thRight}>Postes</th>
                  <th className={TABLE.thRight}>Utilisateurs</th>
                  <th className={TABLE.th}>Créée le</th>
                  <th className={TABLE.thRight}>Actions</th>
                </tr>
              </thead>
              <tbody className={TABLE.body}>
                {pageRows.map((t) => (
                  <tr key={t.id} className={TABLE.row}>
                    <td className={TABLE.td}>
                      <Link href={`/admin/tenants/${t.id}`} className="font-semibold text-foreground hover:text-primary hover:underline">
                        {t.name}
                      </Link>
                      <div className="text-muted-foreground">{t.country || "Pays non renseigné"}</div>
                    </td>
                    <td className={TABLE.td}><TenantStateBadge state={t.licence.state} /></td>
                    <td className={TABLE.td}>
                      {t.licence.deadline ? (
                        <>
                          <div className="text-foreground tabular-nums">{formatDate(t.licence.deadline)}</div>
                          <div className="text-muted-foreground">{deadlineText(t.licence)}</div>
                        </>
                      ) : (
                        <span className="text-muted-foreground">{deadlineText(t.licence)}</span>
                      )}
                    </td>
                    <td className={TABLE.td}>
                      <div className="font-medium text-foreground">{t.planName ?? "Sans formule"}</div>
                      {t.planName && <div className="text-muted-foreground">{formatPlanPrice(t.priceXaf, t.billingPeriod)}</div>}
                    </td>
                    <td className={TABLE.tdRight}>{t.devicesCount}</td>
                    <td className={TABLE.tdRight}>{t.usersCount}</td>
                    <td className={`${TABLE.td} text-muted-foreground tabular-nums`}>{formatDate(t.createdAt)}</td>
                    <td className={TABLE.tdRight}>
                      <div className="flex items-center justify-end gap-2">
                        <Button
                          variant="ghost"
                          size="sm"
                          className={`text-xs h-7 px-2 ${t.status === "suspended" ? "" : "text-destructive hover:text-destructive hover:bg-destructive/10"}`}
                          aria-label={`${t.status === "suspended" ? "Réactiver" : "Suspendre"} ${t.name}`}
                          onClick={() => {
                            setToggled(t);
                            setIsStatusOpen(true);
                          }}
                        >
                          {t.status === "suspended" ? "Réactiver" : "Suspendre"}
                        </Button>
                        <Button asChild variant="outline" size="sm" className="text-xs h-7 px-2.5">
                          <Link href={`/admin/tenants/${t.id}`} aria-label={`Ouvrir la fiche de ${t.name}`}>
                            Fiche
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
                {rows.length === 0 && (
                  <EmptyRow colSpan={8}>
                    {initialTenants.length === 0 ? (
                      "Aucune entreprise pour le moment. Créez la première avec « Nouvelle entreprise »."
                    ) : (
                      <span className="inline-flex flex-wrap items-center justify-center gap-2">
                        Aucune entreprise ne correspond à ces critères.
                        <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => { setSearch(""); setStateFilter("all"); }}>
                          Tout afficher
                        </Button>
                      </span>
                    )}
                  </EmptyRow>
                )}
              </tbody>
            </table>
          </div>
        </div>
        {pager}
      </div>

      <CreateTenantPanel open={isCreateOpen} onOpenChange={setIsCreateOpen} plans={plans} />
      <TenantStatusDialog tenant={toggled} open={isStatusOpen} onOpenChange={setIsStatusOpen} />
    </div>
  );
}

function CreateTenantPanel({ open, onOpenChange, plans }: { open: boolean; onOpenChange: (open: boolean) => void; plans: TenantPlanOption[] }) {
  const router = useRouter();
  const toast = useToast();
  const [planId, setPlanId] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setPlanId("");
      setName("");
      setError(null);
    }
  }, [open]);
  const isTrial = !!plans.find((p) => p.id === planId)?.isTrial;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    try {
      const res = await createTenantAction(formData);
      if (!res.success || !res.data) {
        setError(res.error || "La création a échoué.");
        return;
      }
      toast.success("Entreprise créée", `« ${name.trim()} » est prête à être reliée à un poste.`);
      onOpenChange(false);
      router.push(`/admin/tenants/${res.data.id}`);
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
      icon={Building2}
      title="Nouvelle entreprise"
      description="Un espace séparé est créé pour ses factures, ses clients et ses postes."
      onSubmit={submit}
      submitLabel="Créer l'entreprise"
      busyLabel="Création…"
      busy={busy}
    >
      <PanelField id="tenant-name" label="Raison sociale" required>
        <Input id="tenant-name" name="name" required minLength={2} maxLength={150} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Société de commerce du Gabon SARL" className={FIELD_CLASS} />
      </PanelField>
      <PanelField id="tenant-country" label="Pays">
        <Input id="tenant-country" name="country" maxLength={80} defaultValue="Gabon" className={FIELD_CLASS} />
      </PanelField>
      <PanelField id="tenant-plan" label="Formule" hint="Elle fixe le nombre d'utilisateurs et de postes autorisés.">
        <select id="tenant-plan" name="planId" value={planId} onChange={(e) => setPlanId(e.target.value)} aria-describedby="tenant-plan-hint" className={FIELD_CLASS}>
          <option value="">Sans formule</option>
          {plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </PanelField>
      <PanelField
        id="tenant-licence"
        label={isTrial ? "Durée de l'essai" : "Durée de la licence"}
        hint={isTrial ? "L'entreprise est créée à l'essai ; ses postes passent en consultation seule 7 jours après la fin." : "Sans échéance, l'accès n'est jamais coupé automatiquement."}
      >
        <select key={isTrial ? "trial" : "licence"} id="tenant-licence" name="licenceDays" defaultValue="" aria-describedby="tenant-licence-hint" className={FIELD_CLASS}>
          <option value="">{isTrial ? `${TRIAL_DAYS} jours` : "Sans échéance"}</option>
          {EXTENSION_DAYS.map((d) => <option key={d} value={d}>{d} jours</option>)}
        </select>
      </PanelField>
      <PanelField id="tenant-notes" label="Notes internes" hint="Visibles seulement dans le Hub.">
        <textarea id="tenant-notes" name="notes" rows={4} maxLength={2000} aria-describedby="tenant-notes-hint" placeholder="Contact, contexte commercial, particularités…" className={TEXTAREA_CLASS} />
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
