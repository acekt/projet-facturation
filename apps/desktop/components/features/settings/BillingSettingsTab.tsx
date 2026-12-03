"use client"

import * as React from "react"
import { Percent } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { TAX_REGIMES, PAYMENT_DELAYS } from "@/lib/constants/company"
import { cn } from "@/lib/utils"
import type { Settings } from "@/lib/store"

interface BillingSettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

export function BillingSettingsTab({
  formData,
  setFormData,
  errors,
  setErrors,
  isAdmin,
}: BillingSettingsTabProps) {
  const currentCode = (formData.companyCode || "GM").trim().toUpperCase()

  const hasError = (field: string) => Boolean(errors[field] && errors[field].length > 0)
  const getError = (field: string) => (hasError(field) ? errors[field][0] : null)
  const clearError = (field: string) => {
    setErrors((prev) => {
      if (!prev[field] || prev[field].length === 0) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  // Détection du régime actif
  const currentRegimeId = React.useMemo(() => {
    const tva = formData.tvaRate ?? 18
    const css = formData.cssRate ?? 1
    const tps = formData.tpsRate ?? 0
    if (tva === 18 && css === 1 && tps === 0) return "standard"
    if (tva === 0 && css === 0 && tps === 9.5) return "tps"
    if (tva === 0 && css === 0 && tps === 0) return "exempt"
    return "custom"
  }, [formData.tvaRate, formData.cssRate, formData.tpsRate])

  const handleSelectRegime = (regimeId: string) => {
    const found = TAX_REGIMES.find((r) => r.id === regimeId)
    if (found && regimeId !== "custom") {
      setFormData((prev) => ({
        ...prev,
        tvaRate: found.tva,
        cssRate: found.css,
        tpsRate: found.tps,
      }))
      setErrors((prev) => {
        const next = { ...prev }
        delete next.tvaRate
        delete next.cssRate
        delete next.tpsRate
        return next
      })
    }
  }

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader className="pb-3">
        <div className="flex items-center gap-2">
          <Percent className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Préférences de Facturation & Fiscalité</CardTitle>
        </div>
        <CardDescription>Fiscalité gabonaise (TVA, CSS, TPS), conditions de règlement et règles de numérotation</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Aperçu direct de la numérotation légale */}
        <div className="p-3.5 bg-secondary/40 rounded-xl border border-border space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-foreground">Format de numérotation des pièces</span>
            <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
              Format Officiel
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Facture</span>
                <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 font-mono bg-emerald-500/10 px-1 rounded">FAC</span>
              </div>
              <div className="text-xs font-mono font-bold text-primary truncate">
                FAC-001/{currentCode}/2026
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Devis</span>
                <span className="text-[9px] font-semibold text-teal-600 dark:text-teal-400 font-mono bg-teal-500/10 px-1 rounded">DEV</span>
              </div>
              <div className="text-xs font-mono font-bold text-teal-700 dark:text-teal-300 truncate">
                DEV-001/{currentCode}/2026
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Avoir</span>
                <span className="text-[9px] font-semibold text-amber-600 dark:text-amber-400 font-mono bg-amber-500/10 px-1 rounded">AVR</span>
              </div>
              <div className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 truncate">
                AVR-001/{currentCode}/2026
              </div>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5 md:col-span-3">
            <Label>Régime Fiscal par défaut</Label>
            <Select value={currentRegimeId} onValueChange={handleSelectRegime} disabled={!isAdmin}>
              <SelectTrigger className="bg-secondary/50 border-border text-xs">
                <SelectValue placeholder="Sélectionner le régime fiscal..." />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {TAX_REGIMES.map((r) => (
                  <SelectItem key={r.id} value={r.id} className="text-xs">
                    {r.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label className={hasError("tvaRate") ? "text-destructive" : ""}>
              TVA (%) <span className="text-destructive">*</span>
            </Label>
            <Input
              type="number"
              step="0.1"
              value={formData.tvaRate ?? 0}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, tvaRate: parseFloat(e.target.value) || 0 }))
                clearError("tvaRate")
              }}
              className={cn("bg-secondary/50 border-border tabular-nums font-mono text-xs", hasError("tvaRate") && "border-destructive focus-visible:ring-destructive")}
              disabled={!isAdmin}
            />
            {hasError("tvaRate") && <p className="text-[10px] text-destructive font-medium">{getError("tvaRate")}</p>}
            <p className="text-[10px] text-muted-foreground italic">Taux standard (18 %)</p>
          </div>

          <div className="space-y-1.5">
            <Label>CSS (%) <span className="text-destructive">*</span></Label>
            <Input
              type="number"
              step="0.1"
              value={formData.cssRate ?? 0}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, cssRate: parseFloat(e.target.value) || 0 }))
                clearError("cssRate")
              }}
              className="bg-secondary/50 border-border tabular-nums font-mono text-xs"
              disabled={!isAdmin}
            />
            <p className="text-[10px] text-muted-foreground italic">Contribution Spéciale de Solidarité (1%)</p>
          </div>

          <div className="space-y-1.5">
            <Label>TPS (%)</Label>
            <Input
              type="number"
              step="0.1"
              value={formData.tpsRate ?? 0}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, tpsRate: parseFloat(e.target.value) || 0 }))
                clearError("tpsRate")
              }}
              className="bg-secondary/50 border-border tabular-nums font-mono text-xs"
              disabled={!isAdmin}
            />
            <p className="text-[10px] text-muted-foreground italic">Taxe sur Prestations de Services (9.5%)</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <Label className={hasError("companyCode") ? "text-destructive" : ""}>
              Code Entreprise (Ex: GM) <span className="text-destructive">*</span>
            </Label>
            <Input
              value={formData.companyCode || ""}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, companyCode: e.target.value.toUpperCase() }))
                clearError("companyCode")
              }}
              className={cn("bg-secondary/50 border-border font-mono uppercase font-bold text-xs", hasError("companyCode") && "border-destructive focus-visible:ring-destructive")}
              disabled={!isAdmin}
            />
            {hasError("companyCode") && <p className="text-[10px] text-destructive font-medium">{getError("companyCode")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className={hasError("quotePrefix") ? "text-destructive" : ""}>
              Préfixe des Devis (Ex: DEV) <span className="text-destructive">*</span>
            </Label>
            <Input
              value={formData.quotePrefix || ""}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, quotePrefix: e.target.value }))
                clearError("quotePrefix")
              }}
              className={cn("bg-secondary/50 border-border font-mono text-xs", hasError("quotePrefix") && "border-destructive focus-visible:ring-destructive")}
              disabled={!isAdmin}
            />
            {hasError("quotePrefix") && <p className="text-[10px] text-destructive mt-1 font-medium">{getError("quotePrefix")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label className={hasError("invoicePrefix") ? "text-destructive" : ""}>
              Préfixe des Factures (Ex: FAC) <span className="text-destructive">*</span>
            </Label>
            <Input
              value={formData.invoicePrefix || ""}
              onChange={(e) => {
                setFormData((prev) => ({ ...prev, invoicePrefix: e.target.value }))
                clearError("invoicePrefix")
              }}
              className={cn("bg-secondary/50 border-border font-mono text-xs", hasError("invoicePrefix") && "border-destructive focus-visible:ring-destructive")}
              disabled={!isAdmin}
            />
            {hasError("invoicePrefix") && <p className="text-[10px] text-destructive mt-1 font-medium">{getError("invoicePrefix")}</p>}
          </div>
        </div>

        <div className="space-y-2">
          <Label>Délai de règlement par défaut</Label>
          <Select
            value={PAYMENT_DELAYS.find((d) => (formData.mentionsLegales || "").includes(d)) || "À 30 jours"}
            onValueChange={(val) => {
              const currentMentions = formData.mentionsLegales || ""
              const hasDelay = PAYMENT_DELAYS.some((d) => currentMentions.includes(d))
              let newMentions = currentMentions
              if (hasDelay) {
                for (const d of PAYMENT_DELAYS) {
                  newMentions = newMentions.replace(d, val)
                }
              } else {
                newMentions = currentMentions.trim() ? `${currentMentions}\nConditions de règlement : ${val}` : `Conditions de règlement : ${val}`
              }
              setFormData((prev) => ({ ...prev, mentionsLegales: newMentions }))
            }}
            disabled={!isAdmin}
          >
            <SelectTrigger className="bg-secondary/50 border-border text-xs">
              <SelectValue placeholder="Choisir le délai de règlement par défaut..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {PAYMENT_DELAYS.map((d) => (
                <SelectItem key={d} value={d} className="text-xs">
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="mentions-legales">Conditions & Mentions Légales en pied de page</Label>
          <Textarea
            id="mentions-legales"
            value={formData.mentionsLegales || ""}
            onChange={(e) => setFormData((prev) => ({ ...prev, mentionsLegales: e.target.value }))}
            placeholder="Saisir les mentions légales et conditions de vente..."
            className="bg-secondary/50 border-border min-h-[100px] text-xs"
            disabled={!isAdmin}
          />
        </div>
      </CardContent>
    </Card>
  )
}
