"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FolderLock, ScrollText } from "lucide-react";
import { DetailsNote } from "@workspace/ui/components/details";
import { FieldRow } from "@workspace/ui/components/field-row";
import { Input } from "@workspace/ui/components/input";
import { QuickChoices } from "@workspace/ui/components/quick-choices";
import { ofName } from "@workspace/ui/lib/french";
import { breakGlassAccessAction } from "@/app/admin/tenants/actions";
import { PanelError, SidePanel } from "@/components/admin/side-panel";
import { MIN_SUPPORT_REASON } from "@/lib/constants";
import { CONNECTION_ERROR } from "./contract-tab";

const DURATIONS = [
  { value: 30, label: "30 min" },
  { value: 60, label: "1 heure" },
  { value: 120, label: "2 heures" },
  { value: 240, label: "4 heures" },
];

/** Bris de glace (ADR-0105) : lecture seule, durée limitée, motif obligatoire. */
export function SupportAccessDialog({ tenantId, tenantName, open, onOpenChange }: {
  tenantId: string;
  tenantName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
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
      icon={FolderLock}
      tone="ambre"
      title="Ouvrir un accès support"
      description={`Lecture seule des factures, devis et clients ${ofName(tenantName)}, pour une durée limitée (bris de glace).`}
      onSubmit={submit}
      submitLabel="Ouvrir l'accès"
      busyLabel="Ouverture…"
      submitDisabled={reason.trim().length < MIN_SUPPORT_REASON}
      busy={busy}
    >
      <DetailsNote icon={ScrollText} tone="ambre">
        Ces données appartiennent à l&apos;entreprise. Chaque liste et chaque document consultés sont inscrits dans le journal d&apos;audit, avec votre compte et l&apos;heure.
      </DetailsNote>
      <FieldRow id="support-reason" label="Motif" required hint={`${MIN_SUPPORT_REASON} caractères au moins\u00a0: numéro de ticket, demande du client ou incident.`}>
        {(aria) => <Input {...aria} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Ex : ticket 9281, écart de TVA signalé par le client" />}
      </FieldRow>
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">Durée</p>
        <QuickChoices label="Durée de l'accès" options={DURATIONS} value={minutes} onChange={setMinutes} />
        <p className="text-sm text-muted-foreground">L&apos;accès se ferme seul à l&apos;échéance. Vous pouvez le fermer avant depuis le bandeau.</p>
      </div>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
