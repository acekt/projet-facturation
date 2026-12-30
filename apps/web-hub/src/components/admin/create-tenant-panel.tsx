"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { QuickChoices } from "@workspace/ui/components/quick-choices";
import { Textarea } from "@workspace/ui/components/textarea";
import { createTenantAction } from "@/app/admin/tenants/actions";
import { FormSelect } from "@/components/admin/form-select";
import { PanelError, PanelField, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { EXTENSION_DAYS, TRIAL_DAYS } from "@/lib/constants";

export interface TenantPlanOption {
  id: string;
  name: string;
  isTrial?: boolean;
}

/** Inscription d'une entreprise cliente. */
export function CreateTenantPanel({ open, onOpenChange, plans }: { open: boolean; onOpenChange: (open: boolean) => void; plans: TenantPlanOption[] }) {
  const router = useRouter();
  const toast = useToast();
  const [planId, setPlanId] = useState("");
  /** 0 : durée habituelle (essai de 14 jours, licence sans échéance). */
  const [days, setDays] = useState(0);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setPlanId("");
      setDays(0);
      setName("");
      setError(null);
    }
  }, [open]);
  const isTrial = !!plans.find((p) => p.id === planId)?.isTrial;

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    formData.set("planId", planId);
    formData.set("licenceDays", days ? String(days) : "");
    setBusy(true);
    setError(null);
    try {
      const res = await createTenantAction(formData);
      if (!res.success || !res.data) {
        setError(res.error || "La création a échoué.");
        return;
      }
      toast.success("Entreprise ajoutée", `«\u00a0${name.trim()}\u00a0» est prête à être reliée à un poste.`);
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
      title="Ajouter une entreprise"
      description="Un espace séparé est créé pour ses factures, ses clients et ses postes."
      onSubmit={submit}
      submitLabel="Ajouter l'entreprise"
      busyLabel="Ajout…"
      busy={busy}
    >
      <PanelField id="tenant-name" label="Raison sociale" required>
        {(aria) => (
          <Input {...aria} name="name" required minLength={2} maxLength={150} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Société de commerce du Gabon SARL" />
        )}
      </PanelField>
      <PanelField id="tenant-country" label="Pays">
        {(aria) => <Input {...aria} name="country" maxLength={80} defaultValue="Gabon" />}
      </PanelField>
      <PanelField id="tenant-plan" label="Formule" hint="Elle fixe le nombre d'utilisateurs et de postes autorisés.">
        {(aria) => (
          <FormSelect
            aria={aria}
            value={planId}
            onChange={(id) => {
              setPlanId(id);
              setDays(0);
            }}
            options={[{ value: "", label: "Sans formule" }, ...plans.map((p) => ({ value: p.id, label: p.name }))]}
          />
        )}
      </PanelField>
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{isTrial ? "Durée de l'essai" : "Durée de la licence"}</p>
        <QuickChoices
          label={isTrial ? "Durée de l'essai" : "Durée de la licence"}
          className="grid-flow-row grid-cols-3"
          options={[
            { value: 0, label: isTrial ? `${TRIAL_DAYS} jours` : "Sans échéance" },
            ...EXTENSION_DAYS.map((d) => ({ value: d as number, label: `${d} jours` })),
          ]}
          value={days}
          onChange={setDays}
        />
        <p className="text-sm text-muted-foreground">
          {isTrial
            ? "L'entreprise est créée à l'essai\u00a0; ses postes passent en consultation seule 7 jours après la fin."
            : days === 0
              ? "Sans échéance, l'accès n'est jamais coupé automatiquement."
              : "Ses postes passent en consultation seule 7 jours après l'échéance."}
        </p>
      </div>
      <PanelField id="tenant-notes" label="Notes internes" optional hint="Visibles seulement dans le Hub.">
        {(aria) => <Textarea {...aria} name="notes" rows={4} maxLength={2000} placeholder="Contact, contexte commercial, particularités" className="min-h-28" />}
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
