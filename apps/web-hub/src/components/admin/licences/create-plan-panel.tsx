"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { BadgePlus } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { Textarea } from "@workspace/ui/components/textarea";
import { FormSelect } from "@/components/admin/form-select";
import { PanelError, PanelField, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { BILLING_PERIOD_LABELS } from "@/lib/format";
import { createPlanAction } from "@/lib/kpi/licenceActions";
import { planCodeFrom } from "@/lib/plan-code";

const PERIODS = Object.entries(BILLING_PERIOD_LABELS).map(([value, label]) => ({ value, label }));

export function CreatePlanPanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const router = useRouter();
  const toast = useToast();
  const [name, setName] = useState("");
  /** `null` : le code suit le nom tant qu'il n'a pas été modifié à la main. */
  const [code, setCode] = useState<string | null>(null);
  const [period, setPeriod] = useState("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setName("");
    setCode(null);
    setPeriod("monthly");
    setError(null);
  }, [open]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    formData.set("billingPeriod", period);
    setBusy(true);
    setError(null);
    try {
      const res = await createPlanAction(formData);
      if (!res.success) {
        setError(res.error || "La création de la formule a échoué.");
        return;
      }
      toast.success(`Formule «\u00a0${name.trim()}\u00a0» créée`, "Elle peut être attribuée depuis la fiche d'une entreprise.");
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
      icon={BadgePlus}
      tone="turquoise"
      title="Créer une formule"
      description="Les quotas sont appliqués : au-delà, un nouvel utilisateur ou un nouveau poste est refusé."
      onSubmit={submit}
      submitLabel="Créer la formule"
      busyLabel="Création…"
      busy={busy}
    >
      <PanelField id="plan-name" label="Nom" required>
        {(aria) => <Input {...aria} name="name" required minLength={3} maxLength={80} autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex : Croissance" />}
      </PanelField>
      <PanelField id="plan-code" label="Code" required hint="Identifiant interne, définitif&nbsp;: lettres sans accent, chiffres, «&nbsp;-&nbsp;» et «&nbsp;_&nbsp;».">
        {(aria) => (
          <Input
            {...aria}
            name="code"
            required
            minLength={3}
            maxLength={40}
            pattern="[A-Za-z0-9_\-]+"
            title="Lettres sans accent, chiffres, «&nbsp;-&nbsp;» et «&nbsp;_&nbsp;»"
            autoComplete="off"
            value={code ?? planCodeFrom(name)}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Ex : croissance"
          />
        )}
      </PanelField>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <PanelField id="plan-price" label="Prix (FCFA)" required hint="0 pour une formule gratuite.">
          {(aria) => <Input {...aria} name="priceXaf" type="number" inputMode="numeric" required min={0} step={1} defaultValue={25000} />}
        </PanelField>
        <PanelField id="plan-period" label="Périodicité">
          {(aria) => <FormSelect aria={aria} value={period} onChange={setPeriod} options={PERIODS} />}
        </PanelField>
        <PanelField id="plan-users" label="Utilisateurs autorisés" required>
          {(aria) => <Input {...aria} name="maxUsers" type="number" inputMode="numeric" required min={1} step={1} defaultValue={5} />}
        </PanelField>
        <PanelField id="plan-devices" label="Postes autorisés" required>
          {(aria) => <Input {...aria} name="maxDevices" type="number" inputMode="numeric" required min={1} step={1} defaultValue={3} />}
        </PanelField>
      </div>
      <PanelField id="plan-description" label="Description" optional>
        {(aria) => <Textarea {...aria} name="description" rows={3} maxLength={300} placeholder="À qui s'adresse cette formule" />}
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
