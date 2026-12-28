"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ShieldAlert } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { toggleTenantStatusAction } from "@/app/admin/tenants/actions";
import { FIELD_CLASS, PanelError, PanelField, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { MIN_REASON } from "@/lib/constants";
import type { TenantStatus } from "@/lib/kpi/rules";

/** Suspension et réactivation : même fenêtre depuis la liste et depuis la fiche de l'entreprise. */
export function TenantStatusDialog({ tenant, open, onOpenChange, onChanged }: {
  tenant: { id: string; name: string; status: TenantStatus } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged?: (status: TenantStatus) => void;
}) {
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
  }, [open, tenant?.id]);

  // Le texte reste celui de l'action confirmée pendant la fermeture animée.
  const suspended = tenant?.status === "suspended";
  const submit = async () => {
    if (!tenant) return;
    setBusy(true);
    setError(null);
    try {
      const res = await toggleTenantStatusAction({ tenantId: tenant.id, status: suspended ? "active" : "suspended", reason });
      if (!res.success || !res.data) {
        setError(res.error || "Le changement de statut a échoué.");
        return;
      }
      toast.success(`${tenant.name} : ${suspended ? "suspension levée" : "entreprise suspendue"}`, res.message);
      onChanged?.(res.data.status);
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
      open={open && !!tenant}
      onOpenChange={onOpenChange}
      icon={suspended ? CheckCircle2 : ShieldAlert}
      tone={suspended ? "primary" : "danger"}
      title={suspended ? "Réactiver l'entreprise" : "Suspendre l'entreprise"}
      description={
        suspended
          ? `${tenant?.name} retrouve l'état qu'elle avait avant la suspension (cliente ou à l'essai).`
          : `Les postes de ${tenant?.name} passent en consultation seule à leur prochaine synchronisation. Leurs données restent en place.`
      }
      onSubmit={submit}
      submitLabel={suspended ? "Réactiver l'entreprise" : "Suspendre l'entreprise"}
      submitTone={suspended ? "primary" : "danger"}
      submitDisabled={!suspended && reason.trim().length < MIN_REASON}
      busy={busy}
    >
      <PanelField
        id="tenant-status-reason"
        label={suspended ? "Motif de la réactivation (facultatif)" : "Motif de la suspension"}
        required={!suspended}
        hint={suspended ? "Inscrit dans le journal d'audit." : `${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit et affiché sur la fiche de l'entreprise.`}
      >
        <Input
          id="tenant-status-reason"
          className={FIELD_CLASS}
          value={reason}
          maxLength={300}
          aria-describedby="tenant-status-reason-hint"
          onChange={(e) => setReason(e.target.value)}
          placeholder={suspended ? "Ex : règlement reçu" : "Ex : abonnement échu, relances sans réponse"}
        />
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
