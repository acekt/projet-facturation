"use client"

import * as React from "react"
import { ShieldAlert } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { FieldRow } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
import { SessionTimeoutChoice } from "@/components/features/settings/SessionTimeoutChoice"
import type { Settings } from "@/lib/store"

interface SecuritySettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

export function SecuritySettingsTab({
  formData,
  setFormData,
  errors,
  setErrors,
  isAdmin,
}: SecuritySettingsTabProps) {
  const currentTimeout = formData.sessionTimeout ?? 60

  const handleSelectTimeout = (val: number) => {
    setFormData((prev) => ({ ...prev, sessionTimeout: val }))
    setErrors((prev) => {
      const { sessionTimeout: _fixed, ...rest } = prev
      return rest
    })
  }

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Sécurité et accès</CardTitle>
        </div>
        <CardDescription>Déconnexion automatique quand l&apos;application n&apos;est plus utilisée</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-4">
          <SessionTimeoutChoice value={currentTimeout} onChange={handleSelectTimeout} disabled={!isAdmin} />
          <FieldRow
            id="session-timeout"
            label="Autre durée, en minutes"
            error={errors.sessionTimeout?.[0]}
            hint={currentTimeout === 0 ? "0 : la session ne se ferme jamais toute seule. Déconseillé sur un poste partagé." : `La session se ferme après ${currentTimeout} minute${currentTimeout > 1 ? "s" : ""} sans activité.`}
            className="max-w-xs"
          >
            {(aria) => (
              <NumberField {...aria} value={currentTimeout} onValueChange={handleSelectTimeout} className="bg-secondary/50 border-border tabular-nums" disabled={!isAdmin} />
            )}
          </FieldRow>
        </div>

        <p className="text-sm text-muted-foreground max-w-prose">
          Vos données sont enregistrées sur ce poste. Protégez aussi l&apos;ordinateur par un mot de passe et ne partagez
          pas vos comptes : chaque action est tracée dans le journal d&apos;audit au nom de son auteur.
        </p>
      </CardContent>
    </Card>
  )
}
