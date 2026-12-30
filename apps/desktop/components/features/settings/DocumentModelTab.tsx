"use client"

import * as React from "react"
import { SectionCard } from "@/components/features/common/SectionCard"
import { DocumentColorChoice, DocumentModelChoice } from "@/components/features/settings/DocumentModelPicker"
import type { Settings } from "@/lib/store"

interface DocumentModelTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

/** Apparence des documents de l'entreprise : leur contenu, lui, ne dépend jamais du modèle. */
export function DocumentModelTab({ formData, setFormData, errors, setErrors, isAdmin }: DocumentModelTabProps) {
  const setField = (field: "documentModel" | "documentColor") => (value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const { [field]: _fixed, ...rest } = prev
      return rest
    })
  }
  const errorText = (field: "documentModel" | "documentColor") =>
    errors[field]?.[0] && (
      <p role="alert" className="pt-2 text-sm font-medium text-destructive">
        {errors[field][0]}
      </p>
    )

  return (
    <div className="space-y-5">
      <SectionCard title="Modèle" hint="Le même pour vos factures, devis et avoirs, y compris ceux déjà émis.">
        <div className="pt-3">
          <DocumentModelChoice settings={formData} disabled={!isAdmin} onChange={setField("documentModel")} />
          {errorText("documentModel")}
        </div>
      </SectionCard>
      <SectionCard title="Couleur" hint="Pour les titres, le tableau et le total.">
        <div className="pt-3">
          <DocumentColorChoice settings={formData} disabled={!isAdmin} onChange={setField("documentColor")} />
          {errorText("documentColor")}
        </div>
      </SectionCard>
    </div>
  )
}
