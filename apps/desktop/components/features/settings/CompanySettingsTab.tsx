"use client"

import * as React from "react"
import { Mail } from "lucide-react"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { Input } from "@workspace/ui/components/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { FieldRow } from "@/components/features/common/FieldRow"
import { SectionCard } from "@/components/features/common/SectionCard"
import { LogoPicker } from "@/components/features/settings/LogoPicker"
import { OHADA_LEGAL_FORMS, GABON_CITIES, replaceCompanyCity } from "@/lib/constants/company"
import type { Settings } from "@/lib/store"

interface CompanySettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

export function CompanySettingsTab({ formData, setFormData, errors, setErrors, isAdmin }: CompanySettingsTabProps) {
  const isListedLegalForm = OHADA_LEGAL_FORMS.some((f) => f.value === formData.legalForm && f.value !== "Autre")
  // Déduit de la valeur : la liste suit aussi un réglage reçu par la synchronisation.
  const isCustomLegalForm = !isListedLegalForm
  // Même condition que la fenêtre d'envoi : sans mot de passe enregistré, aucun e-mail ne part.
  const isSmtpConfigured = Boolean(formData.smtpHost?.trim() && formData.smtpUser?.trim() && (formData.smtpPassConfigured ?? formData.smtpPass))

  const setField = (field: keyof Settings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const { [field]: _fixed, ...rest } = prev
      return rest
    })
  }

  return (
    <SectionCard title="Votre entreprise" hint="Ces informations figurent sur chaque document." className="@container/formulaire">
      <div className="grid gap-x-4 gap-y-5 pt-3 @min-[300px]/formulaire:grid-cols-2">
        <LogoPicker logo={formData.logo} error={errors.logo?.[0]} disabled={!isAdmin} onChange={(logo) => setField("logo", logo)} className="col-span-full" />

        <FieldRow id="company-name" label="Nom" required error={errors.companyName?.[0]} className="col-span-full">
          {(aria) => (
            <Input
              {...aria}
              value={formData.companyName || ""}
              onChange={(e) => setField("companyName", e.target.value)}
              placeholder="Nom officiel de l'entreprise"
              maxLength={255}
              disabled={!isAdmin}
            />
          )}
        </FieldRow>

        <FieldRow id="legal-form" label="Forme juridique" required error={errors.legalForm?.[0]} className="col-span-full">
          {(aria) => (
            <>
              <Select
                value={isListedLegalForm ? formData.legalForm : "Autre"}
                onValueChange={(val) => setField("legalForm", val === "Autre" ? "" : val)}
                disabled={!isAdmin}
              >
                <SelectTrigger {...(isCustomLegalForm ? { "aria-label": "Forme juridique" } : aria)} className="w-full min-w-0">
                  <SelectValue placeholder="Choisir la forme juridique" />
                </SelectTrigger>
                <SelectContent>
                  {OHADA_LEGAL_FORMS.map((form) => (
                    <SelectItem key={form.value} value={form.value}>
                      {form.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {isCustomLegalForm && (
                <Input
                  {...aria}
                  value={formData.legalForm || ""}
                  onChange={(e) => setField("legalForm", e.target.value)}
                  placeholder="Préciser la forme juridique"
                  maxLength={255}
                  disabled={!isAdmin}
                />
              )}
            </>
          )}
        </FieldRow>

        <FieldRow id="company-address" label="Adresse" error={errors.address?.[0]} className="col-span-full">
          {(aria) => (
            <Input
              {...aria}
              value={formData.address || ""}
              onChange={(e) => setField("address", e.target.value)}
              placeholder="Quartier, rue, ville"
              disabled={!isAdmin}
            />
          )}
        </FieldRow>

        <FieldRow id="company-city" label="Ville du siège">
          {(aria) => (
            <Select
              value={GABON_CITIES.find((c) => (formData.address || "").toLowerCase().includes(c.toLowerCase())) || ""}
              onValueChange={(city) => setField("address", replaceCompanyCity(formData.address, city))}
              disabled={!isAdmin}
            >
              <SelectTrigger {...aria} className="w-full min-w-0">
                <SelectValue placeholder="Choisir la ville" />
              </SelectTrigger>
              <SelectContent>
                {GABON_CITIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FieldRow>

        <FieldRow id="company-phone" label="Téléphone" error={errors.phone?.[0]}>
          {(aria) => (
            <Input {...aria} type="tel" value={formData.phone || ""} onChange={(e) => setField("phone", e.target.value)} disabled={!isAdmin} />
          )}
        </FieldRow>

        <FieldRow id="company-email" label="E-mail" error={errors.email?.[0]} className="col-span-full">
          {(aria) => (
            <Input {...aria} type="email" value={formData.email || ""} onChange={(e) => setField("email", e.target.value)} disabled={!isAdmin} />
          )}
        </FieldRow>

        <div className="col-span-full grid gap-x-4 gap-y-5 @min-[360px]/formulaire:grid-cols-[2fr_3fr]">
          <FieldRow id="company-nif" label="NIF" hint="Identifiant fiscal" error={errors.nif?.[0]}>
            {(aria) => <Input {...aria} value={formData.nif || ""} onChange={(e) => setField("nif", e.target.value)} disabled={!isAdmin} />}
          </FieldRow>
          <FieldRow id="company-rccm" label="RCCM" hint="Registre du commerce" error={errors.rccm?.[0]}>
            {(aria) => <Input {...aria} value={formData.rccm || ""} onChange={(e) => setField("rccm", e.target.value)} disabled={!isAdmin} />}
          </FieldRow>
        </div>
      </div>

      <div data-testid="smtp-env-status-badge" className="mt-6 flex items-center gap-3 border-t border-border pt-4">
        <IconBubble icon={Mail} tone={isSmtpConfigured ? "turquoise" : "ambre"} />
        <div className="min-w-0 text-sm">
          <p className="font-semibold text-foreground">{isSmtpConfigured ? "Envoi d'e-mails actif" : "Envoi d'e-mails à configurer"}</p>
          <p className="text-xs text-pretty text-muted-foreground">
            {isSmtpConfigured ? "Vos documents partent de votre messagerie." : "Depuis le bouton «\u00a0Envoyer\u00a0» d'une facture ou d'un devis."}
          </p>
        </div>
      </div>
    </SectionCard>
  )
}
