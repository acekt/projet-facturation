"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, CircleCheck, Database } from "lucide-react";
import { DetailsNote } from "@workspace/ui/components/details";
import { FieldRow } from "@workspace/ui/components/field-row";
import { Input } from "@workspace/ui/components/input";
import { ofName } from "@workspace/ui/lib/french";
import { toggleTenantStatusAction } from "@/app/admin/tenants/actions";
import { PanelError, SidePanel } from "@/components/admin/side-panel";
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
      toast.success(`${tenant.name}\u00a0: ${suspended ? "suspension levée" : "entreprise suspendue"}`, res.message);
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
      icon={suspended ? CircleCheck : Ban}
      tone={suspended ? "turquoise" : "corail"}
      title={suspended ? "Réactiver l'entreprise" : "Suspendre l'entreprise"}
      description={
        suspended
          ? `${tenant?.name} retrouve l'état qu'elle avait avant la suspension (cliente ou à l'essai).`
          : `Les postes ${ofName(tenant?.name ?? "")} passent en consultation seule à leur prochaine synchronisation.`
      }
      onSubmit={submit}
      submitLabel={suspended ? "Réactiver l'entreprise" : "Suspendre l'entreprise"}
      submitDisabled={!suspended && reason.trim().length < MIN_REASON}
      busy={busy}
    >
      {!suspended && (
        <DetailsNote icon={Database} tone="neutre">
          Les données de l&apos;entreprise restent en place&nbsp;: une réactivation lui rend son accès tel qu&apos;il était.
        </DetailsNote>
      )}
      <FieldRow
        id="tenant-status-reason"
        label={suspended ? "Motif de la réactivation" : "Motif de la suspension"}
        required={!suspended}
        optional={suspended}
        hint={suspended ? "Inscrit dans le journal d'audit." : `${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit et affiché sur la fiche de l'entreprise.`}
      >
        {(aria) => (
          <Input
            {...aria}
            value={reason}
            maxLength={300}
            onChange={(e) => setReason(e.target.value)}
            placeholder={suspended ? "Ex : règlement reçu" : "Ex : abonnement échu, relances sans réponse"}
          />
        )}
      </FieldRow>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
