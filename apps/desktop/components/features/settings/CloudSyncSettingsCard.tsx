"use client";

import * as React from "react";
import { Cloud, CloudOff } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card";
import { Switch } from "@workspace/ui/components/switch";
import { getCloudSyncPreference, setCloudSyncPreference } from "@/app/actions/cloud-preference.actions";
import { supabaseSession } from "@/lib/auth/supabaseSession";

/**
 * Réglage « Synchronisation Cloud » de ce poste (2026-11-23).
 * Désactivé : l'application ne contacte jamais Supabase. Activé : la synchronisation reprend
 * à la prochaine connexion (une session Cloud est ouverte en même temps que la session locale).
 */
export function CloudSyncSettingsCard({ isAdmin }: { isAdmin: boolean }) {
  const [enabled, setEnabled] = React.useState<boolean | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    let current = true;
    getCloudSyncPreference()
      .then((res) => { if (current) setEnabled(Boolean(res.success && res.data?.enabled)); })
      .catch(() => { if (current) setEnabled(false); });
    return () => { current = false; };
  }, []);

  const handleChange = async (next: boolean) => {
    if (!isAdmin || isSaving) return;
    setIsSaving(true);
    try {
      const res = await setCloudSyncPreference(next);
      if (!res.success) {
        toast.error(res.error || "Impossible d'enregistrer le réglage");
        return;
      }
      setEnabled(res.data.enabled);
      supabaseSession.setEnabled(res.data.enabled);
      toast.success(
        res.data.enabled
          ? "Synchronisation Cloud activée. Elle démarrera à votre prochaine connexion."
          : "Synchronisation Cloud désactivée. L'application ne contacte plus le Cloud."
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="bg-card border-border shadow-sm mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          {enabled ? <Cloud className="w-5 h-5 text-primary" /> : <CloudOff className="w-5 h-5 text-muted-foreground" />}
          Synchronisation Cloud
        </CardTitle>
        <CardDescription>
          Envoi et réception des données avec le Cloud (Supabase) toutes les 5 minutes. Réglage propre à ce poste.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex items-start justify-between gap-6">
        <div className="text-sm text-muted-foreground space-y-1">
          <p>
            <span className="font-medium text-foreground">Désactivée :</span> l&apos;application fonctionne uniquement en local et ne
            contacte jamais le Cloud (ni à la connexion, ni en arrière-plan).
          </p>
          <p>
            <span className="font-medium text-foreground">Activée :</span> à chaque connexion, une session Cloud est ouverte avec les
            mêmes identifiants, puis les données sont synchronisées.
          </p>
          {!isAdmin && <p className="text-xs">Seul un administrateur peut modifier ce réglage.</p>}
        </div>
        <div className="flex items-center gap-3 shrink-0 pt-1">
          <span className="text-sm font-medium" aria-live="polite">
            {enabled === null ? "…" : enabled ? "Activée" : "Désactivée"}
          </span>
          <Switch
            aria-label="Synchronisation Cloud"
            checked={enabled === true}
            disabled={!isAdmin || isSaving || enabled === null}
            onCheckedChange={(checked) => void handleChange(checked)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
