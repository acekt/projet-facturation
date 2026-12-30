"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Unplug } from "lucide-react";
import { FieldRow } from "@workspace/ui/components/field-row";
import { Input } from "@workspace/ui/components/input";
import { releaseDeviceAction } from "@/app/admin/tenants/actions";
import { PanelError, SidePanel } from "@/components/admin/side-panel";
import { useToast } from "@/components/admin/toast-context";
import { MIN_REASON } from "@/lib/constants";
import { CONNECTION_ERROR } from "./contract-tab";

export function ReleaseDeviceDialog({ tenantId, device, open, onOpenChange }: {
  tenantId: string;
  device: { deviceId: string; label: string } | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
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
  }, [open, device?.deviceId]);

  const submit = async () => {
    if (!device) return;
    setBusy(true);
    setError(null);
    try {
      const res = await releaseDeviceAction({ tenantId, deviceId: device.deviceId, reason });
      if (!res.success) {
        setError(res.error || "La libération du poste a échoué.");
        return;
      }
      toast.success(`Poste «\u00a0${device.label}\u00a0» libéré`, "Sa place est rendue à la formule.");
      onOpenChange(false);
      router.refresh();
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SidePanel
      open={open && !!device}
      onOpenChange={onOpenChange}
      icon={Unplug}
      tone="corail"
      title={`Libérer le poste «\u00a0${device?.label ?? ""}\u00a0»`}
      description="La place est rendue à la formule. Si ce poste se synchronise de nouveau, il devra reprendre une place et sera refusé si le quota est atteint."
      onSubmit={submit}
      submitLabel="Libérer le poste"
      busyLabel="Libération…"
      submitDisabled={reason.trim().length < MIN_REASON}
      busy={busy}
    >
      <FieldRow id="release-reason" label="Motif" required hint={`${MIN_REASON} caractères au moins. Inscrit dans le journal d'audit.`}>
        {(aria) => <Input {...aria} value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="Ex : poste remplacé, ordinateur volé" />}
      </FieldRow>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
