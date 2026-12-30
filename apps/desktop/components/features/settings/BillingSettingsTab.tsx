"use client"

import * as React from "react"
import { Input } from "@workspace/ui/components/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import { FieldRow } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
import { SectionCard } from "@/components/features/common/SectionCard"
import { NumberingPreview, type NextNumbers } from "@/components/features/settings/NumberingPreview"
import { TAX_REGIMES, PAYMENT_DELAYS, detectTaxRegime } from "@/lib/constants/company"
import type { Settings } from "@/lib/store"
import { sanitizeNumberingCode } from "@/lib/utils/company-identifiers"
import { readPaymentDelay, writePaymentDelay } from "@/lib/utils/payment-terms"

interface BillingSettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
  /** Prochains numéros réels ; absents tant qu'ils ne sont pas lus. */
  nextNumbers?: NextNumbers | null
}

const RATES = [
  { id: "tva-rate", field: "tvaRate", label: "TVA (%)", hint: "Standard\u00a0: 18\u00a0%", required: true },
  { id: "css-rate", field: "cssRate", label: "CSS (%)", hint: "Solidarité\u00a0: 1\u00a0%", required: true },
  { id: "tps-rate", field: "tpsRate", label: "TPS (%)", hint: "Prestations\u00a0: 9,5\u00a0%", required: false },
] as const

const CODES = [
  { id: "company-code", field: "companyCode", label: "Code", hint: "Exemple\u00a0: GM" },
  { id: "invoice-prefix", field: "invoicePrefix", label: "Factures", hint: "Exemple\u00a0: FAC" },
  { id: "quote-prefix", field: "quotePrefix", label: "Devis", hint: "Exemple\u00a0: DEV" },
] as const

export function BillingSettingsTab({ formData, setFormData, errors, setErrors, isAdmin, nextNumbers }: BillingSettingsTabProps) {
  const error = (field: string) => errors[field]?.[0]
  const clearErrors = (...fields: string[]) =>
    setErrors((prev) => (fields.some((field) => prev[field]) ? Object.fromEntries(Object.entries(prev).filter(([field]) => !fields.includes(field))) : prev))
  const setField = (field: keyof Settings, value: string | number) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    clearErrors(field)
  }

  const handleSelectRegime = (regimeId: string) => {
    const regime = TAX_REGIMES.find((r) => r.id === regimeId)
    if (!regime || regimeId === "custom") return
    setFormData((prev) => ({ ...prev, tvaRate: regime.tva, cssRate: regime.css, tpsRate: regime.tps }))
    clearErrors("tvaRate", "cssRate", "tpsRate")
  }

  return (
    <div className="space-y-5">
      <SectionCard title="Numérotation" hint="La suite continue&nbsp;: changer un code ne la remet pas à zéro." className="@container/formulaire">
        <div className="space-y-5 pt-3">
          <NumberingPreview companyCode={formData.companyCode} invoicePrefix={formData.invoicePrefix} quotePrefix={formData.quotePrefix} next={nextNumbers} />
          <div className="grid grid-cols-3 gap-x-4 gap-y-5">
            {CODES.map(({ id, field, label, hint }) => (
              <FieldRow key={id} id={id} label={label} required error={error(field)} hint={hint}>
                {(aria) => (
                  <Input
                    {...aria}
                    value={formData[field] || ""}
                    onChange={(e) => setField(field, sanitizeNumberingCode(e.target.value))}
                    maxLength={12}
                    className="font-semibold uppercase"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>
            ))}
          </div>
        </div>
      </SectionCard>

      <SectionCard title="Taxes" hint="Cochées d'office sur un nouveau devis ou une nouvelle facture." className="@container/formulaire">
        <div className="grid grid-cols-3 gap-x-4 gap-y-5 pt-3">
          <FieldRow id="tax-regime" label="Régime fiscal" className="col-span-full">
            {(aria) => (
              <Select value={detectTaxRegime(formData)} onValueChange={handleSelectRegime} disabled={!isAdmin}>
                <SelectTrigger {...aria} className="w-full">
                  <SelectValue placeholder="Choisir le régime fiscal" />
                </SelectTrigger>
                <SelectContent>
                  {TAX_REGIMES.map((r) => (
                    <SelectItem key={r.id} value={r.id} disabled={r.id === "custom"}>
                      {r.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>
          {RATES.map(({ id, field, label, hint, required }) => (
            <FieldRow key={id} id={id} label={label} required={required} error={error(field)} hint={hint}>
              {(aria) => (
                <NumberField {...aria} decimals value={formData[field]} onValueChange={(v) => setField(field, v)} className="tabular-nums" disabled={!isAdmin} />
              )}
            </FieldRow>
          ))}
        </div>
      </SectionCard>

      <SectionCard title="Règlement et mentions" hint="Reprises dans les notes des nouveaux devis et factures.">
        <div className="space-y-5 pt-3">
          <FieldRow id="payment-delay" label="Délai de règlement" hint="Donne l'échéance des nouvelles factures.">
            {(aria) => (
              <Select
                value={readPaymentDelay(formData.mentionsLegales) ?? ""}
                onValueChange={(val) => setField("mentionsLegales", writePaymentDelay(formData.mentionsLegales, val))}
                disabled={!isAdmin}
              >
                <SelectTrigger {...aria} className="w-full">
                  <SelectValue placeholder="Non précisé (30 jours)" />
                </SelectTrigger>
                <SelectContent>
                  {PAYMENT_DELAYS.map((d) => (
                    <SelectItem key={d} value={d}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FieldRow>

          <FieldRow id="mentions-legales" label="Conditions et mentions légales" error={error("mentionsLegales")}>
            {(aria) => (
              <Textarea
                {...aria}
                value={formData.mentionsLegales || ""}
                onChange={(e) => setField("mentionsLegales", e.target.value)}
                maxLength={5000}
                className="min-h-[120px]"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
        </div>
      </SectionCard>
    </div>
  )
}
