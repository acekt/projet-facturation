"use client"

import { ChevronUp, Percent } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover"
import { PopoverHeading, PopoverRow, PopoverRule } from "@workspace/ui/components/popover-parts"
import { SwitchRow } from "@/components/features/common/SwitchRow"
import { formatCurrency } from "@/lib/utils"
import type { TaxFlags } from "@/lib/utils/document-draft"
import { formatTaxRate } from "@/lib/utils/tax-rate"

const TAX_LINES = [
  { key: "css", name: "CSS", rate: "cssRate", amount: "cssAmount" },
  { key: "tps", name: "TPS", rate: "tpsRate", amount: "tpsAmount" },
  { key: "tva", name: "TVA", rate: "tvaRate", amount: "tvaAmount" },
] as const

/** Taxes d'un document, une par une, avec ce que chacune ajoute au total (ADR-0109). */
export function TaxesPopover({
  idPrefix,
  title,
  hint,
  totals,
  rates,
  taxes,
  onTaxesChange,
  disabled = false,
}: {
  /** Début de l'identifiant des trois interrupteurs : « document » donne `document-css`. */
  idPrefix: string
  title: string
  hint: string
  totals: Record<(typeof TAX_LINES)[number]["amount"] | "taxBase", number>
  rates: Record<(typeof TAX_LINES)[number]["rate"], number>
  taxes: TaxFlags
  onTaxesChange: (taxes: TaxFlags) => void
  disabled?: boolean
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline">
          <Percent /> Taxes <ChevronUp className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[336px]">
        <PopoverHeading title={title} hint={hint} />
        <div className="space-y-3.5 pt-2.5">
          {TAX_LINES.map(({ key, name, rate, amount }) => (
            <SwitchRow
              key={key}
              id={`${idPrefix}-${key}`}
              label={`${name} (${formatTaxRate(rates[rate])})`}
              hint={taxes[key] ? formatCurrency(totals[amount]) : "Non appliquée"}
              checked={taxes[key]}
              onCheckedChange={(checked) => onTaxesChange({ ...taxes, [key]: checked })}
              disabled={disabled}
            />
          ))}
        </div>
        <PopoverRule className="mt-3.5" />
        <PopoverRow label="Base taxable" value={formatCurrency(totals.taxBase)} className="pb-0" />
      </PopoverContent>
    </Popover>
  )
}
