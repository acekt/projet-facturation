"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck, CalendarPlus } from "lucide-react";
import { DetailsNote } from "@workspace/ui/components/details";
import { FieldRow } from "@workspace/ui/components/field-row";
import { Input } from "@workspace/ui/components/input";
import { QuickChoices } from "@workspace/ui/components/quick-choices";
import { PanelError, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { EXTENSION_DAYS, MIN_REASON } from "@/lib/constants";
import { formatLongDate } from "@/lib/format";
import { extendLicenseAction } from "@/lib/kpi/licenceActions";
import type { TenantState } from "@/lib/kpi/rules";

const DURATIONS = EXTENSION_DAYS.map((days) => ({ value: days as number, label: `${days} jours` }));

/** Échéance après prolongation : même calcul que l'action serveur (la plus tardive entre aujourd'hui et l'échéance). */
export function extendedDeadline(deadline: string | null, days: number, now: number = Date.now()): number {
  return Math.max(now, deadline ? new Date(deadline).getTime() || 0 : 0) + days * 86_400_000;
}

/** Ce que la nouvelle échéance change pour l'entreprise. */
function consequence(state: TenantState | undefined, hasDeadline: boolean): string {
  if (state === "expired" || state === "grace") return "Les jours sont comptés à partir d'aujourd'hui et l'entreprise retrouve un accès complet.";
  if (state === "suspended") return "L'entreprise reste suspendue jusqu'à sa réactivation.";
  return hasDeadline ? "Les jours restants sont conservés." : "";
}

export interface LicenceToExtend { id: string; name: string; state: TenantState; deadline: string | null }

/** Prolongation d'une licence : même fenêtre depuis l'accueil, la fiche de l'entreprise et la page des licences. */
export function ExtendLicenceDialog({ tenant, open, onOpenChange }: {
  tenant: LicenceToExtend | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [days, setDays] = useState<number>(365);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (open) {
      setDays(365);
      setReason("");
      setError(null);
    }
  }, [open, tenant?.id]);

  const submit = async () => {
    if (!tenant) return;
    setBusy(true);
    setError(null);
    try {
      const res = await extendLicenseAction(tenant.id, days, reason.trim());
      if (!res.success) {
        setError(res.error || "La prolongation a échoué.");
        return;
      }
      toast.success(`${tenant.name}\u00a0: licence prolongée de ${days} jours`, res.message);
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
      icon={CalendarPlus}
      title="Prolonger la licence"
      description={
        <>
          {tenant?.name} :{" "}
          {tenant?.deadline ? `échéance actuelle le ${formatLongDate(tenant.deadline)}` : "aucune échéance pour le moment, la prolongation en fixe une"}.
        </>
      }
      onSubmit={submit}
      submitLabel={`Prolonger de ${days} jours`}
      submitDisabled={reason.trim().length < MIN_REASON}
      busy={busy}
    >
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">Durée</p>
        <QuickChoices label="Durée de la prolongation" options={DURATIONS} value={days} onChange={setDays} />
      </div>
      <div aria-live="polite">
        <DetailsNote icon={CalendarCheck} tone="turquoise">
          Nouvelle échéance&nbsp;: <strong className="font-bold">{formatLongDate(extendedDeadline(tenant?.deadline ?? null, days))}</strong>.{" "}
          {consequence(tenant?.state, !!tenant?.deadline)}
        </DetailsNote>
      </div>
      <FieldRow id="extend-reason" label="Motif" required hint={`${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit.`}>
        {(aria) => (
          <Input {...aria} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Ex : renouvellement annuel réglé, facture n° 12" />
        )}
      </FieldRow>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
