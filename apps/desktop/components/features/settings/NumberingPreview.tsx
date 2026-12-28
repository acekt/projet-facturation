"use client"

import * as React from "react"
import { DEFAULT_COMPANY_CODE } from "@/lib/constants/company"
import { getLocalTodayIso } from "@/lib/utils"

/** Même nettoyage que la numérotation du serveur (lib/api/numbering.ts). */
const cleanPrefix = (value: string | null | undefined, fallback: string) =>
  (value || "").trim().replace(/[-/]+$/, "").toUpperCase() || fallback

export function previewDocumentNumber(prefix: string, companyCode: string | null | undefined): string {
  const code = (companyCode || "").trim().toUpperCase() || DEFAULT_COMPANY_CODE
  return `${prefix}-001/${code}/${getLocalTodayIso().slice(0, 4)}`
}

/** Premiers numéros que donnera la numérotation : identique à l'installation et dans les paramètres. */
export function NumberingPreview({
  companyCode,
  invoicePrefix,
  quotePrefix,
}: {
  companyCode?: string | null
  invoicePrefix?: string | null
  quotePrefix?: string | null
}) {
  const previews = [
    { label: "Facture", prefix: cleanPrefix(invoicePrefix, "FAC") },
    { label: "Devis", prefix: cleanPrefix(quotePrefix, "DEV") },
    { label: "Avoir", prefix: "AVR" },
  ]
  return (
    <div className="p-3.5 bg-secondary/40 rounded-xl border border-border space-y-2.5">
      <p className="text-sm font-medium text-foreground">Aperçu de la numérotation</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {previews.map((preview) => (
          <div key={preview.label} className="p-2.5 rounded-lg bg-card border border-border/80 space-y-1 min-w-0">
            <p className="text-xs text-muted-foreground">{preview.label}</p>
            <p className="text-sm font-mono font-semibold text-foreground truncate">
              {previewDocumentNumber(preview.prefix, companyCode)}
            </p>
          </div>
        ))}
      </div>
    </div>
  )
}
