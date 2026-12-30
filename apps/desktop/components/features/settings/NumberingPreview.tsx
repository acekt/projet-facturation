"use client"

import * as React from "react"
import { DEFAULT_COMPANY_CODE } from "@/lib/constants/company"
import { getLocalTodayIso } from "@/lib/utils"
import type { PrintableType } from "@/lib/utils/printable-document"

/** Même nettoyage que la numérotation du serveur (lib/api/numbering.ts). */
export const cleanPrefix = (value: string | null | undefined, fallback: string) =>
  (value || "").trim().replace(/[-/]+$/, "").toUpperCase() || fallback

/** « FAC-152/ADS/2026 » : le rang (et la caisse, « P1-152 »), puis l'année. */
const SEQUENCE = /-((?:[A-Z]+\d+-)?\d+)\/[^/]*\/(\d{4})$/

/**
 * Numéro que donneront ces réglages. `next` est le prochain numéro réel : le préfixe et le code peuvent changer pendant la
 * saisie, le rang continue. Sans lui (installation), la numérotation commence à 001.
 */
export function previewDocumentNumber(prefix: string, companyCode: string | null | undefined, next?: string | null): string {
  const code = (companyCode || "").trim().toUpperCase() || DEFAULT_COMPANY_CODE
  const [, sequence, year] = SEQUENCE.exec(next ?? "") ?? []
  return `${prefix}-${sequence ?? "001"}/${code}/${year ?? getLocalTodayIso().slice(0, 4)}`
}

export interface NextNumbers {
  invoice: string
  quote: string
  creditNote: string
}

interface NumberingSettings {
  companyCode?: string | null
  invoicePrefix?: string | null
  quotePrefix?: string | null
}

/** Prochain numéro de chaque type de document, avec les réglages affichés. */
export function previewDocumentNumbers({ companyCode, invoicePrefix, quotePrefix }: NumberingSettings, next?: NextNumbers | null): Record<PrintableType, string> {
  return {
    facture: previewDocumentNumber(cleanPrefix(invoicePrefix, "FAC"), companyCode, next?.invoice),
    devis: previewDocumentNumber(cleanPrefix(quotePrefix, "DEV"), companyCode, next?.quote),
    avoir: previewDocumentNumber("AVR", companyCode, next?.creditNote),
  }
}

/** Prochain numéro de chaque document : identique à l'installation et dans les paramètres. */
export function NumberingPreview({ next, ...settings }: NumberingSettings & { next?: NextNumbers | null }) {
  const numbers = previewDocumentNumbers(settings, next)
  const rows = [
    { label: "Prochaine facture", number: numbers.facture },
    { label: "Prochain devis", number: numbers.devis },
    { label: "Prochain avoir", number: numbers.avoir },
  ]
  return (
    <dl className="divide-y divide-border rounded-xl bg-surface-sunken px-4 text-sm">
      {rows.map(({ label, number }) => (
        <div key={label} className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 truncate font-bold text-foreground tabular-nums" title={number}>{number}</dd>
        </div>
      ))}
    </dl>
  )
}
