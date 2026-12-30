"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Megaphone } from "lucide-react";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { Input } from "@workspace/ui/components/input";
import { NoticeBar, type NoticeTone } from "@workspace/ui/components/notice-bar";
import { Textarea } from "@workspace/ui/components/textarea";
import { FormSelect } from "@/components/admin/form-select";
import { PanelError, PanelField, SidePanel } from "@/components/admin/side-panel";
import { LEVEL_ICONS } from "@/components/admin/state-pills";
import { useToast } from "@/components/admin/toast-context";
import { formatNumber, localDay } from "@/lib/format";
import { createAnnouncementAction } from "@/lib/kpi/announcementActions";
import { ANNOUNCEMENT_LEVELS } from "@/lib/labels";

/** Bandeau des postes : mêmes couleurs que dans leur application. */
const BANNER_TONES: Record<string, NoticeTone> = { info: "info", warning: "warning", maintenance: "maintenance", critical: "danger" };
const LEVELS = Object.entries(ANNOUNCEMENT_LEVELS).map(([value, { label }]) => ({ value, label }));

export function CreateAnnouncementPanel({ open, onOpenChange, tenants, onCreated }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tenants: Array<{ id: string; name: string }>;
  onCreated: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [target, setTarget] = useState("");
  const [level, setLevel] = useState("info");
  const [endDay, setEndDay] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    setTitle("");
    setBody("");
    setTarget("");
    setLevel("info");
    setEndDay("");
    setError(null);
  }, [open]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    const formData = new FormData(e.currentTarget);
    formData.set("targetTenantId", target);
    formData.set("level", level);
    formData.set("endsAt", endDay);
    setBusy(true);
    setError(null);
    try {
      const res = await createAnnouncementAction(formData);
      if (!res.success) {
        setError(res.error || "La diffusion a échoué.");
        return;
      }
      toast.success("Annonce diffusée", "Elle s'affiche sur les postes à leur prochaine synchronisation (toutes les 5 minutes environ).");
      onCreated();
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
      icon={Megaphone}
      tone="violet"
      title="Diffuser une annonce"
      description="Le message s'affiche en haut de l'application des entreprises choisies."
      onSubmit={submit}
      submitLabel={target ? "Diffuser à cette entreprise" : "Diffuser à toutes les entreprises"}
      busyLabel="Diffusion…"
      busy={busy}
    >
      <PanelField id="announcement-title" label="Titre" required>
        {(aria) => (
          <Input {...aria} name="title" required minLength={3} maxLength={120} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Ex : maintenance ce samedi" />
        )}
      </PanelField>
      <PanelField id="announcement-body" label="Message" required>
        {(aria) => (
          <Textarea
            {...aria}
            name="body"
            required
            minLength={5}
            maxLength={1000}
            rows={4}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Ex : la synchronisation sera coupée de 22 h à 23 h. Vous pouvez continuer à facturer pendant ce temps."
            className="min-h-28"
          />
        )}
      </PanelField>
      <PanelField id="announcement-target" label="Destinataires">
        {(aria) => (
          <FormSelect
            aria={aria}
            value={target}
            onChange={setTarget}
            options={[
              { value: "", label: tenants.length > 0 ? `Toutes les entreprises (${formatNumber(tenants.length)})` : "Toutes les entreprises" },
              ...tenants.map((t) => ({ value: t.id, label: t.name })),
            ]}
          />
        )}
      </PanelField>
      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <PanelField id="announcement-level" label="Niveau">
          {(aria) => <FormSelect aria={aria} value={level} onChange={setLevel} options={LEVELS} />}
        </PanelField>
        <PanelField id="announcement-end" label="Dernier jour d'affichage" optional>
          {(aria) => <DatePicker {...aria} label="Dernier jour d'affichage" value={endDay} onChange={setEndDay} min={localDay()} clearable placeholder="Sans date de fin" />}
        </PanelField>
      </div>
      <div>
        <p className="pb-2 text-sm font-medium text-foreground">Aperçu sur les postes</p>
        <div className="rounded-2xl bg-surface-sunken p-3" style={{ "--page": "0px" } as React.CSSProperties}>
          <div className="[&>aside]:mb-0">
            <NoticeBar tone={BANNER_TONES[level] ?? "info"} icon={LEVEL_ICONS[level] ?? LEVEL_ICONS.info} aria-label="Aperçu de l'annonce">
              <strong className="mr-2 font-bold">{title.trim() || "Titre de l'annonce"}</strong>
              <span>{body.trim() || "Votre message."}</span>
            </NoticeBar>
          </div>
        </div>
      </div>
      <PanelError>{error}</PanelError>
    </SidePanel>
  );
}
