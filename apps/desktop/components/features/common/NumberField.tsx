"use client"

import * as React from "react"
import { Input } from "@workspace/ui/components/input"

const SPACES = /[\s\u00a0\u202f]/g

/** Montant écrit avec des points ou des virgules de milliers : « 1.500.000 », « 1.500,00 ». */
const GROUPED = /^(\d{1,3}(?:[.,]\d{3})+)(?:[.,](\d{0,2}))?$/

/**
 * « 1 500,5 » ou « 1500.5 FCFA » → 1500.5 ; texte illisible → null.
 * Un montant en FCFA n'a pas de centimes : « 1.500 » y vaut mille cinq cents (il devenait 2).
 */
export function parseNumberInput(raw: string, decimals = false): number | null {
  const compact = raw.replace(SPACES, "").replace(/(FCFA|XAF)$/i, "")
  const grouped = decimals ? null : GROUPED.exec(compact)
  const cleaned = grouped ? `${grouped[1].replace(/[.,]/g, "")}.${grouped[2] ?? ""}` : compact.replace(",", ".")
  if (cleaned === "") return 0
  if (!/^\d*(\.\d*)?$/.test(cleaned) || cleaned === ".") return null
  const value = Number(cleaned)
  if (!Number.isFinite(value)) return null
  return decimals ? Math.round(value * 100) / 100 : Math.round(value)
}

export function formatNumberInput(value: number, decimals = false): string {
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: decimals ? 2 : 0 })
    .format(value)
    .replace(/[\u00a0\u202f]/g, " ")
}

type NumberFieldProps = Omit<React.ComponentProps<typeof Input>, "value" | "defaultValue" | "onChange" | "type"> & {
  value: number | null | undefined
  onValueChange: (value: number) => void
  /** Deux décimales au plus (quantités). Les montants en FCFA sont entiers. */
  decimals?: boolean
  /** Champ vide au lieu de « 0 » : montant obligatoire pas encore saisi. */
  emptyWhenZero?: boolean
}

/**
 * Champ numérique commun (ADR-0106).
 *
 * Les champs `type="number"` affichaient « 05 » après avoir effacé puis tapé 5, changeaient de valeur au
 * défilement de la molette, et un montant n'avait pas de séparateur de milliers. Ici : la saisie reste libre tant
 * que le champ a le focus (virgule ou point), puis la valeur est affichée comme partout ailleurs (« 1 500 000 »).
 */
export function NumberField({ value, onValueChange, decimals = false, emptyWhenZero = false, onFocus, onBlur, ...props }: NumberFieldProps) {
  const [draft, setDraft] = React.useState<string | null>(null)
  const current = Number(value) || 0
  const formatted = current === 0 && emptyWhenZero ? "" : formatNumberInput(current, decimals)

  return (
    <Input
      autoComplete="off"
      {...props}
      type="text"
      inputMode={decimals ? "decimal" : "numeric"}
      value={draft ?? formatted}
      onFocus={(e) => {
        setDraft(current === 0 && emptyWhenZero ? "" : String(current).replace(".", ","))
        // Après le rendu : la valeur brute remplace la valeur mise en forme, puis on la sélectionne.
        const input = e.currentTarget
        requestAnimationFrame(() => {
          if (document.activeElement === input) input.select()
        })
        onFocus?.(e)
      }}
      onChange={(e) => {
        const next = parseNumberInput(e.target.value, decimals)
        if (next === null) return
        setDraft(e.target.value)
        onValueChange(next)
      }}
      onBlur={(e) => {
        setDraft(null)
        onBlur?.(e)
      }}
    />
  )
}
