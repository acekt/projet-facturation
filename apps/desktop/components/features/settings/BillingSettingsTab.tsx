"use client"

import * as React from "react"
import { Percent } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { FieldRow } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
import { NumberingPreview } from "@/components/features/settings/NumberingPreview"
import { TAX_REGIMES, PAYMENT_DELAYS, detectTaxRegime } from "@/lib/constants/company"
import { sanitizeNumberingCode } from "@/lib/utils/company-identifiers"
import { readPaymentDelay, writePaymentDelay } from "@/lib/utils/payment-terms"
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
  const error = (field: string) => errors[field]?.[0]
  const setField = (field: keyof Settings, value: string | number) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const currentRegimeId = detectTaxRegime(formData)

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
      <CardHeader>
        <div className="flex items-center gap-2">
          <Percent className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Facturation et fiscalité</CardTitle>
        </div>
        <CardDescription>Taxes, délai de règlement, numérotation et mentions imprimées sur vos documents</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <NumberingPreview
          companyCode={formData.companyCode}
          invoicePrefix={formData.invoicePrefix}
          quotePrefix={formData.quotePrefix}
        />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FieldRow id="company-code" label="Code de l'entreprise" required error={error("companyCode")} hint="Exemple : GM">
            {(aria) => (
              <Input
                {...aria}
                value={formData.companyCode || ""}
                onChange={(e) => setField("companyCode", sanitizeNumberingCode(e.target.value))}
                maxLength={12}
                className="bg-secondary/50 border-border font-mono uppercase"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="invoice-prefix" label="Préfixe des factures" required error={error("invoicePrefix")} hint="Exemple : FAC">
            {(aria) => (
              <Input
                {...aria}
                value={formData.invoicePrefix || ""}
                onChange={(e) => setField("invoicePrefix", sanitizeNumberingCode(e.target.value))}
                maxLength={12}
                className="bg-secondary/50 border-border font-mono uppercase"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="quote-prefix" label="Préfixe des devis" required error={error("quotePrefix")} hint="Exemple : DEV">
            {(aria) => (
              <Input
                {...aria}
                value={formData.quotePrefix || ""}
                onChange={(e) => setField("quotePrefix", sanitizeNumberingCode(e.target.value))}
                maxLength={12}
                className="bg-secondary/50 border-border font-mono uppercase"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <FieldRow id="tax-regime" label="Régime fiscal" className="md:col-span-3" hint="Détermine les taxes cochées sur un nouveau devis ou une nouvelle facture">
            {(aria) => (
              <Select value={currentRegimeId} onValueChange={handleSelectRegime} disabled={!isAdmin}>
                <SelectTrigger {...aria} className="w-full bg-secondary/50 border-border">
                  <SelectValue placeholder="Choisir le régime fiscal" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {TAX_REGIMES.map((r) => (
                    <SelectItem key={r.id} value={r.id} disabled={r.id === "custom"}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>
          <FieldRow id="tva-rate" label="TVA (%)" required error={error("tvaRate")} hint="Taux standard : 18 %">
            {(aria) => (
              <NumberField {...aria} decimals value={formData.tvaRate} onValueChange={(v) => setField("tvaRate", v)} className="bg-secondary/50 border-border tabular-nums" disabled={!isAdmin} />
            )}
          </FieldRow>
          <FieldRow id="css-rate" label="CSS (%)" required error={error("cssRate")} hint="Contribution spéciale de solidarité : 1 %">
            {(aria) => (
              <NumberField {...aria} decimals value={formData.cssRate} onValueChange={(v) => setField("cssRate", v)} className="bg-secondary/50 border-border tabular-nums" disabled={!isAdmin} />
            )}
          </FieldRow>
          <FieldRow id="tps-rate" label="TPS (%)" error={error("tpsRate")} hint="Taxe sur les prestations de services : 9,5 %">
            {(aria) => (
              <NumberField {...aria} decimals value={formData.tpsRate} onValueChange={(v) => setField("tpsRate", v)} className="bg-secondary/50 border-border tabular-nums" disabled={!isAdmin} />
            )}
          </FieldRow>
        </div>

        <FieldRow id="payment-delay" label="Délai de règlement" hint="Donne l'échéance des nouvelles factures et s'inscrit dans les mentions ci-dessous">
          {(aria) => (
            <Select
              value={readPaymentDelay(formData.mentionsLegales) ?? ""}
              onValueChange={(val) => setField("mentionsLegales", writePaymentDelay(formData.mentionsLegales, val))}
              disabled={!isAdmin}
            >
              <SelectTrigger {...aria} className="w-full bg-secondary/50 border-border">
                <SelectValue placeholder="Non précisé (30 jours)" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {PAYMENT_DELAYS.map((d) => (
                  <SelectItem key={d} value={d}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FieldRow>

        <FieldRow id="mentions-legales" label="Conditions et mentions légales" error={error("mentionsLegales")} hint="Reprises dans les notes des nouveaux devis et factures">
          {(aria) => (
            <Textarea
              {...aria}
              value={formData.mentionsLegales || ""}
              onChange={(e) => setField("mentionsLegales", e.target.value)}
              maxLength={5000}
              className="bg-secondary/50 border-border min-h-[100px]"
              disabled={!isAdmin}
            />
          )}
        </FieldRow>
      </CardContent>
    </Card>
  )
}
