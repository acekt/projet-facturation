"use client"

import * as React from "react"
import { CircleAlert } from "lucide-react"
import { toast } from "sonner"
import { setCloudSyncPreference } from "@/app/actions/cloud-preference.actions"
import { DetailsNote, DetailsRows } from "@/components/features/common/DetailsDialog"
import { SectionCard } from "@/components/features/common/SectionCard"
import { SwitchRow } from "@/components/features/common/SwitchRow"
import { supabaseSession } from "@/lib/auth/supabaseSession"
import type { CloudState } from "@/lib/utils/data-status"
import { capitalize } from "@/lib/utils/french"
import { formatTimestamp, formatTimestampRelative } from "@/lib/utils/date-time"

/**
 * Copie dans le Cloud, réglage propre à ce poste. Désactivée : l'application ne contacte jamais Supabase. Activée : la
 * synchronisation reprend à la prochaine connexion (une session Cloud s'ouvre avec la session locale). L'état affiché est
 * l'état réel : session, dernier envoi, dernière erreur.
 */
export function CloudSyncSettingsCard({ isAdmin, state, onChanged }: { isAdmin: boolean; state: CloudState | null; onChanged: () => Promise<void> }) {
  const [isSaving, setIsSaving] = React.useState(false)

  const handleChange = async (next: boolean) => {
    if (!isAdmin || isSaving) return
    setIsSaving(true)
    try {
      const res = await setCloudSyncPreference(next)
      if (!res.success) {
        toast.error(res.error || "Le réglage n'a pas pu être enregistré.")
        return
      }
      supabaseSession.setEnabled(res.data.enabled)
      await onChanged()
      toast.success(
        res.data.enabled
          ? "Copie dans le Cloud activée. Elle démarrera à votre prochaine connexion."
          : "Copie dans le Cloud désactivée. Facturier ne contacte plus le Cloud."
      )
    } catch {
      toast.error("Le réglage n'a pas pu être enregistré.")
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <SectionCard title="Copie dans le Cloud" hint="Un double de vos données, partagé entre vos postes. Réglage propre à celui-ci.">
      <div className="space-y-3 pt-3">
        <SwitchRow
          id="cloud-sync"
          label="Copier dans le Cloud"
          hint={state?.enabled ? "Toutes les cinq minutes, quand la connexion est là." : "Désactivée\u00a0: Facturier ne contacte jamais le Cloud."}
          checked={state?.enabled === true}
          disabled={!isAdmin || isSaving || state === null}
          onCheckedChange={(checked) => void handleChange(checked)}
        />
        {state?.enabled && (
          <div aria-live="polite" className="border-t border-border">
            <DetailsRows
              rows={[
                ["Session", state.connected === null ? "Vérification…" : state.connected ? "Ouverte" : "Fermée\u00a0: reconnectez-vous pour l'ouvrir"],
                ["Dernière copie", state.lastSyncAt ? capitalize(formatTimestampRelative(state.lastSyncAt)) : "Aucune pour le moment"],
              ]}
            />
            {state.lastError && (
              <DetailsNote icon={CircleAlert} tone="corail">
                {state.lastErrorAt ? `Échec le ${formatTimestamp(state.lastErrorAt)}\u00a0: ` : ""}
                {state.lastError}
              </DetailsNote>
            )}
          </div>
        )}
      </div>
    </SectionCard>
  )
}
