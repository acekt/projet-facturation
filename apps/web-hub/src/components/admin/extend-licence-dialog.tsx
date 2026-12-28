"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus } from "lucide-react";
import { Input } from "@workspace/ui/components/input";
import { cn } from "@workspace/ui/lib/utils";
import { FIELD_CLASS, PanelError, PanelField, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { EXTENSION_DAYS, MIN_REASON } from "@/lib/constants";
import { formatDate } from "@/lib/format";
import { extendLicenseAction } from "@/lib/kpi/licenceActions";
import type { TenantState } from "@/lib/kpi/rules";

/** Échéance après prolongation : même calcul que l'action serveur (la plus tardive entre aujourd'hui et l'échéance). */
export function extendedDeadline(deadline: string | null, days: number, now: number = Date.now()): number {
  return Math.max(now, deadline ? new Date(deadline).getTime() || 0 : 0) + days * 86_400_000;
}

/** Prolongation d'une licence : même fenêtre depuis la fiche de l'entreprise et depuis la page des licences. */
export function ExtendLicenceDialog({ tenant, open, onOpenChange }: {
  tenant: { id: string; name: string; state: TenantState; deadline: string | null } | null;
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
      toast.success(`${tenant.name} : licence prolongée de ${days} jours`, res.message);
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
          {tenant?.deadline ? `échéance actuelle le ${formatDate(tenant.deadline)}` : "aucune échéance pour le moment, la prolongation en fixe une"}.
        </>
      }
      onSubmit={submit}
      submitLabel={`Prolonger de ${days} jours`}
      submitDisabled={reason.trim().length < MIN_REASON}
      busy={busy}
    >
      <fieldset className="space-y-1.5">
        <legend className="text-xs font-semibold text-foreground">Durée</legend>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
          {EXTENSION_DAYS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => setDays(d)}
              className={cn(
                "h-10 rounded-xl border text-xs cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                days === d ? "border-primary bg-primary/10 text-primary font-semibold" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {d} jours
            </button>
          ))}
        </div>
      </fieldset>
      <p className="text-xs text-foreground rounded-xl bg-secondary/50 border border-border p-3" aria-live="polite">
        Nouvelle échéance : <strong className="tabular-nums">{formatDate(extendedDeadline(tenant?.deadline ?? null, days))}</strong>.{" "}
        {tenant?.state === "expired" || tenant?.state === "grace"
          ? "Les jours sont comptés à partir d'aujourd'hui et l'entreprise retrouve un accès complet."
          : tenant?.state === "suspended"
            ? "L'entreprise reste suspendue jusqu'à sa réactivation."
            : tenant?.deadline
              ? "Les jours restants sont conservés."
              : ""}
      </p>
      <PanelField id="extend-reason" label="Motif" required hint={`${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit.`}>
        <Input
          id="extend-reason"
          value={reason}
          maxLength={300}
          onChange={(e) => setReason(e.target.value)}
          aria-describedby="extend-reason-hint"
          placeholder="Ex : renouvellement annuel réglé, facture n°…"
          className={FIELD_CLASS}
        />
      </PanelField>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
