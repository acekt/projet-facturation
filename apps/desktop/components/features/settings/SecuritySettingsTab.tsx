"use client"

import * as React from "react"
import { FieldRow } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
import { SectionCard } from "@/components/features/common/SectionCard"
import { SessionTimeoutChoice } from "@/components/features/settings/SessionTimeoutChoice"
import type { Settings } from "@/lib/store"
import { formatIdleDelay } from "@/lib/utils/protection"

interface SecuritySettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

/** Déconnexion automatique d'un poste laissé ouvert. */
export function SecuritySettingsTab({ formData, setFormData, errors, setErrors, isAdmin }: SecuritySettingsTabProps) {
  const minutes = formData.sessionTimeout ?? 60

  const setMinutes = (value: number) => {
    setFormData((prev) => ({ ...prev, sessionTimeout: value }))
    setErrors((prev) => {
      const { sessionTimeout: _fixed, ...rest } = prev
      return rest
    })
  }

  return (
    <SectionCard title="Accès à ce poste" hint="Chaque personne a son compte&nbsp;: le journal garde le nom de l'auteur.">
      <div className="space-y-4 pt-3">
        <SessionTimeoutChoice value={minutes} onChange={setMinutes} disabled={!isAdmin} />
        <FieldRow
          id="session-timeout"
          label="Autre durée, en minutes"
          error={errors.sessionTimeout?.[0]}
          hint={minutes === 0 ? "Jamais\u00a0: à éviter si plusieurs personnes utilisent ce poste." : `La session se ferme après ${formatIdleDelay(minutes)} sans activité.`}
        >
          {(aria) => <NumberField {...aria} value={minutes} onValueChange={setMinutes} className="max-w-[160px] tabular-nums" disabled={!isAdmin} />}
        </FieldRow>
      </div>
    </SectionCard>
  )
}
