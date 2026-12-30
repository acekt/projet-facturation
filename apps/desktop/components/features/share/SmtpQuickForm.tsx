"use client";

import * as React from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { Input } from "@workspace/ui/components/input";
import { clearSmtpPasswordAction, updateSettings } from "@/app/actions/settings.actions";
import { testSmtpConnectionAction } from "@/app/actions/share.actions";
import { FieldRow } from "@/components/features/common/FieldRow";
import { PasswordInput } from "@/components/features/common/PasswordInput";
import { useStore } from "@/lib/store";
import { describeActionError } from "@/lib/utils/action-error";

const errorText = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);

type StoreSettings = ReturnType<typeof useStore.getState>["settings"];

/** Configuration rapide du serveur d'envoi, testée avant d'être enregistrée. */
export function SmtpQuickForm({
  settings,
  isPassConfigured,
  onSaved,
  onDone,
}: {
  settings: StoreSettings;
  isPassConfigured: boolean;
  onSaved: (next: Partial<StoreSettings>) => void;
  onDone: () => void;
}) {
  const [host, setHost] = React.useState(settings?.smtpHost || "");
  const [port, setPort] = React.useState(String(settings?.smtpPort || 587));
  const [user, setUser] = React.useState(settings?.smtpUser || "");
  const [pass, setPass] = React.useState("");
  const [secure, setSecure] = React.useState(Boolean(settings?.smtpSecure));
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleClearPass = async () => {
    setIsSaving(true);
    try {
      const response = await clearSmtpPasswordAction();
      if (!response.success || !response.data) throw new Error(describeActionError(response, "Le mot de passe n'a pas pu être supprimé."));
      onSaved(response.data as Partial<StoreSettings>);
      setPass("");
      toast.success("Mot de passe supprimé");
    } catch (err) {
      setError(errorText(err, "Le mot de passe n'a pas pu être supprimé."));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSave = async () => {
    const portNumber = Number(port);
    // Mot de passe vide accepté s'il en existe déjà un : le serveur utilise alors celui qui est enregistré.
    if (!host.trim() || !user.trim() || (!pass && !isPassConfigured)) {
      setError("Renseignez l'hôte, l'identifiant et le mot de passe.");
      return;
    }
    if (!Number.isInteger(portNumber) || portNumber < 1 || portNumber > 65535) {
      setError("Le port est un nombre entre 1 et 65535 (587 ou 465 en général).");
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const smtp = { smtpHost: host.trim(), smtpPort: portNumber, smtpUser: user.trim(), smtpPass: pass, smtpSecure: secure };
      const tested = await testSmtpConnectionAction(smtp);
      if (!tested.success) throw new Error(describeActionError(tested, "Le serveur d'envoi n'a pas répondu."));
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, ...current } = (settings || {}) as StoreSettings & { id?: number };
      const saved = await updateSettings({ ...current, ...smtp });
      if (!saved.success || !saved.data) throw new Error(describeActionError(saved, "La configuration n'a pas pu être enregistrée."));
      onSaved(saved.data as Partial<StoreSettings>);
      toast.success("Envoi d'e-mails configuré");
      onDone();
    } catch (err) {
      setError(errorText(err, "La configuration n'a pas pu être enregistrée."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mt-3.5 grid grid-cols-1 gap-3.5 rounded-xl border border-border bg-card p-4 text-foreground sm:grid-cols-2">
      <FieldRow id="share-smtp-host" label="Hôte SMTP">
        {(aria) => <Input {...aria} value={host} onChange={(e) => setHost(e.target.value)} placeholder="smtp.exemple.com" />}
      </FieldRow>
      <FieldRow id="share-smtp-port" label="Port">
        {(aria) => <Input {...aria} inputMode="numeric" value={port} onChange={(e) => setPort(e.target.value.replace(/\D/g, "").slice(0, 5))} />}
      </FieldRow>
      <FieldRow id="share-smtp-user" label="Identifiant">
        {(aria) => <Input {...aria} autoComplete="off" value={user} onChange={(e) => setUser(e.target.value)} placeholder="envoi@exemple.com" />}
      </FieldRow>
      <FieldRow id="share-smtp-pass" label="Mot de passe" hint={isPassConfigured ? "Laissez vide pour garder celui qui est enregistré." : undefined}>
        {(aria) => <PasswordInput {...aria} autoComplete="new-password" value={pass} onChange={(e) => setPass(e.target.value)} />}
      </FieldRow>
      <label className="flex cursor-pointer items-center gap-2.5 text-sm sm:col-span-2">
        <Checkbox checked={secure} onCheckedChange={(checked) => setSecure(checked === true)} />
        Connexion SSL/TLS directe (port 465)
      </label>
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive sm:col-span-2">
          {error}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2 sm:col-span-2">
        {isPassConfigured && (
          <Button type="button" size="sm" variant="ghost" onClick={handleClearPass} disabled={isSaving}>
            Supprimer le mot de passe enregistré
          </Button>
        )}
        <Button type="button" size="sm" onClick={handleSave} disabled={isSaving}>
          {isSaving && <Loader2 aria-hidden="true" className="animate-spin motion-reduce:animate-none" />}
          Tester et enregistrer
        </Button>
      </div>
    </div>
  );
}
