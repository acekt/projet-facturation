"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2, UserCheck } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DetailsNote, DetailsRows } from "@workspace/ui/components/details";
import { FieldRow } from "@workspace/ui/components/field-row";
import { cardLinkClassName } from "@workspace/ui/components/section-card";
import { updateTenantPlanAction } from "@/app/admin/tenants/actions";
import { FormSelect } from "@/components/admin/form-select";
import { PanelError } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { formatDate, formatLongDate, formatPlan } from "@/lib/format";
import type { Tenant360Data } from "@/lib/kpi/tenant360";
import { deadlineText } from "@/lib/labels";
import { exceededQuotas } from "@/lib/tenant-file";
import { TabSection } from "./tab-section";

export interface Tenant360PlanOption {
  id: string;
  name: string;
  priceXaf: number;
  billingPeriod: string;
  maxUsers: number | null;
  maxDevices: number | null;
}

export const PLAN_FIELD_ID = "tenant-plan";
export const CONNECTION_ERROR = "La connexion au serveur a échoué. Vérifiez votre connexion, puis réessayez.";

export function ContractTab({ tenant, plan, plans, usersCount, devicesCount }: {
  tenant: Tenant360Data["tenant"];
  plan: Tenant360Data["plan"];
  plans: Tenant360PlanOption[];
  usersCount: number;
  devicesCount: number;
}) {
  const { licence } = tenant;
  return (
    <div className="space-y-7 pt-2.5 pb-1.5">
      <TabSection title="Formule" hint="Elle fixe le prix de l'abonnement, et le nombre d'utilisateurs et de postes autorisés.">
        <PlanForm tenantId={tenant.id} plan={plan} plans={plans} usersCount={usersCount} devicesCount={devicesCount} isTrial={tenant.status === "trial"} />
      </TabSection>
      <TabSection title="Identité et licence">
        <div className="px-3.5">
          <DetailsRows
            rows={[
              ["Raison sociale", tenant.name],
              ["Pays", tenant.country || "Non renseigné"],
              ["Inscrite le", formatDate(tenant.createdAt)],
              [
                tenant.status === "trial" ? "Fin de l'essai" : "Échéance de la licence",
                licence.deadline ? `${formatLongDate(licence.deadline)} (${deadlineText(licence).toLowerCase()})` : deadlineText(licence),
              ],
              ["Identifiant", <span key="id" className="font-code text-[13px] font-normal break-all text-muted-foreground select-all">{tenant.id}</span>],
            ]}
          />
        </div>
      </TabSection>
    </div>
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
  const over = changed ? exceededQuotas(target, usersCount, devicesCount) : [];
  const options = [
    ...(plan ? [] : [{ value: "", label: "Aucune formule attribuée" }]),
    // La formule actuelle peut avoir été retirée du catalogue : sans elle, la liste affichait une autre formule.
    ...(plan && !plans.some((p) => p.id === plan.id) ? [{ value: plan.id, label: `${plan.name} (retirée du catalogue)` }] : []),
    ...plans.map((p) => ({ value: p.id, label: formatPlan(p.name, p.priceXaf, p.billingPeriod) })),
  ];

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
    <form onSubmit={submit} className="space-y-3 px-3.5 pt-1">
      <FieldRow id={PLAN_FIELD_ID} label="Formule de l'entreprise">
        {(aria) => (
          <div className="flex flex-wrap items-center gap-2.5">
            <FormSelect
              aria={aria}
              value={selected}
              onChange={(id) => {
                setSelected(id);
                setError(null);
              }}
              disabled={plans.length === 0 || busy}
              options={options}
              className="w-auto min-w-0 flex-[1_1_300px]"
            />
            <Button type="submit" disabled={busy || !changed}>
              {busy && <Loader2 className="animate-spin" aria-hidden="true" />}
              {busy ? "Changement…" : "Changer de formule"}
            </Button>
          </div>
        )}
      </FieldRow>
      <div role="status" className="space-y-2.5 empty:hidden">
        {changed && isTrial && target.priceXaf > 0 && (
          <DetailsNote icon={UserCheck} tone="turquoise">L&apos;entreprise passera de l&apos;essai à cliente&nbsp;; son échéance est conservée.</DetailsNote>
        )}
        {over.length > 0 && (
          <DetailsNote icon={CircleAlert} tone="ambre">
            Cette formule est déjà dépassée ({over.join("\u00a0; ")})&nbsp;: l&apos;existant est conservé, mais tout ajout sera refusé.
          </DetailsNote>
        )}
      </div>
      {plans.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Aucune formule au catalogue. <Link href="/admin/licences?new=1" className={cardLinkClassName}>Créer une formule</Link>
        </p>
      )}
      <PanelError>{error}</PanelError>
    </form>
  );
}
