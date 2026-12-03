"use client"

import * as React from "react"
import { ShieldAlert, ShieldCheck, Clock } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { SESSION_TIMEOUT_OPTIONS } from "@/lib/constants/company"
import { cn } from "@/lib/utils"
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
    setErrors((prev) => ({ ...prev, sessionTimeout: [] }))
  }

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Sécurité et Accès</CardTitle>
        </div>
        <CardDescription>Paramètres de session locale, politique de verrouillage et déconnexion automatique</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="p-4 bg-secondary/40 rounded-xl border border-border space-y-3">
          <div className="flex items-center justify-between">
            <Label className={cn("text-xs font-bold", errors.sessionTimeout && "text-destructive")}>
              Délai de verrouillage automatique de session <span className="text-destructive">*</span>
            </Label>
            <span className="text-xs font-mono font-bold text-primary">
              {currentTimeout === 0 ? "Désactivé (Jamais)" : `${currentTimeout} minutes`}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {SESSION_TIMEOUT_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => isAdmin && handleSelectTimeout(opt.value)}
                disabled={!isAdmin}
                className={cn(
                  "px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border",
                  currentTimeout === opt.value
                    ? "bg-primary text-primary-foreground border-primary shadow-xs"
                    : "bg-secondary/60 text-muted-foreground border-border hover:text-foreground hover:bg-secondary",
                  !isAdmin && "opacity-60 cursor-not-allowed"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="pt-2 flex items-center gap-3">
            <div className="space-y-1 w-48">
              <Label className="text-[10px] text-muted-foreground font-normal">
                Saisie manuelle personnalisée (minutes) :
              </Label>
              <div className="relative">
                <Clock className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="number"
                  value={currentTimeout}
                  onChange={(e) => {
                    const parsed = parseInt(e.target.value, 10)
                    handleSelectTimeout(isNaN(parsed) ? 0 : Math.max(0, parsed))
                  }}
                  className={cn("bg-card border-border tabular-nums font-mono text-xs pl-8 h-9", errors.sessionTimeout && "border-destructive focus-visible:ring-destructive")}
                  disabled={!isAdmin}
                  min={0}
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed pt-4">
              L'application se verrouille automatiquement après ce temps d'inactivité pour sécuriser l'accès aux finances.
            </p>
          </div>
          {errors.sessionTimeout && <p className="text-[10px] text-destructive font-medium">{errors.sessionTimeout[0]}</p>}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-3.5 rounded-xl bg-secondary/30 border border-border space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <ShieldCheck className="w-4 h-4 text-emerald-500" />
              <span>Chiffrement Local & Souveraineté</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Coffre-fort de données local sécurisé avec contrôle d'intégrité strict, garantissant la confidentialité absolue de vos écritures comptables.
            </p>
          </div>

          <div className="p-3.5 rounded-xl bg-secondary/30 border border-border space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-foreground">
              <ShieldAlert className="w-4 h-4 text-primary" />
              <span>Cloisonnement et protection des données</span>
            </div>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              Toutes les transactions et pièces comptables sont isolées rigoureusement par un identifiant d'entreprise unique et sécurisé.
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
