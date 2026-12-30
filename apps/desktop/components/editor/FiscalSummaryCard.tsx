"use client";

import * as React from "react";
import { ChevronUp, Tag } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@workspace/ui/components/popover";
import { PopoverHeading } from "@workspace/ui/components/popover-parts";
import { FieldRow } from "@/components/features/common/FieldRow";
import { NumberField } from "@/components/features/common/NumberField";
import { QuickChoices } from "@/components/features/common/QuickChoices";
import { TaxesPopover } from "@/components/features/common/TaxesPopover";
import type { ComputedTotals } from "@workspace/database/fiscal";
import { cn, formatNumberOnly } from "@/lib/utils";
import { appliedTaxNames, type TaxFlags } from "@/lib/utils/document-draft";
import { formatTaxRate } from "@/lib/utils/tax-rate";

interface FiscalSummaryCardProps {
  documentType: "facture" | "devis";
  totals: ComputedTotals;
  rates: { cssRate: number; tpsRate: number; tvaRate: number };
  taxes: TaxFlags;
  onTaxesChange: (taxes: TaxFlags) => void;
  discount: number;
  onDiscountChange: (discount: number) => void;
  /** Document verrouillé (converti, émis) ou enregistrement en cours. */
  disabled: boolean;
  /** Boutons du document : aperçu, brouillon, vérification. */
  children: React.ReactNode;
}

/** Pied du document : taxes et remise dans leurs bulles, puis ce que le client devra payer (ADR-0109). */
export function FiscalSummaryCard({ documentType, totals, rates, taxes, onTaxesChange, discount, onDiscountChange, disabled, children }: FiscalSummaryCardProps) {
  const taxNames = appliedTaxNames(taxes);
  const isDiscountTooHigh = discount > 0 && discount > totals.subtotal;
  const line = "flex items-baseline justify-between gap-4 text-sm text-muted-foreground";
  const amount = "font-semibold whitespace-nowrap text-foreground tabular-nums";
  return (
    <div className="shrink-0 border-t border-border bg-surface-sunken px-[22px] pt-4 pb-[18px]">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="flex flex-wrap gap-2">
          <TaxesPopover
            idPrefix="document"
            title={documentType === "facture" ? "Taxes de cette facture" : "Taxes de ce devis"}
            hint="La TPS et la TVA se calculent sur le total hors taxes, CSS comprise."
            totals={totals}
            rates={rates}
            taxes={taxes}
            onTaxesChange={onTaxesChange}
            disabled={disabled}
          />
          <DiscountPopover subtotal={totals.subtotal} discount={discount} onDiscountChange={onDiscountChange} isTooHigh={isDiscountTooHigh} disabled={disabled} />
        </div>
        <dl className="w-full max-w-[330px] min-w-[260px] flex-1 space-y-1">
          {discount > 0 && (
            <>
              <div className={cn(line, "[@media(max-height:719px)]:hidden")}>
                <dt>Total brut HT</dt>
                <dd className={amount}>{formatNumberOnly(totals.subtotal)}</dd>
              </div>
              <div className={cn(line, "[@media(max-height:719px)]:hidden")}>
                <dt>Remise</dt>
                <dd className={amount}>{`\u2212 ${formatNumberOnly(discount)}`}</dd>
              </div>
            </>
          )}
          <div className={cn(line, "[@media(max-height:719px)]:hidden")}>
            <dt>Total hors taxes</dt>
            <dd className={amount}>{formatNumberOnly(totals.netHT)}</dd>
          </div>
          <div className={cn(line, "[@media(max-height:719px)]:hidden")}>
            <dt>{taxNames || "Aucune taxe"}</dt>
            <dd className={amount}>{formatNumberOnly(totals.cssAmount + totals.tpsAmount + totals.tvaAmount)}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 pt-1">
            <dt className="font-bold">Total TTC</dt>
            <dd aria-live="polite" className="text-[27px] leading-[1.15] font-bold tracking-[-0.03em] whitespace-nowrap tabular-nums">
              {formatNumberOnly(totals.total)}
              <span className="text-sm font-medium tracking-normal text-muted-foreground"> FCFA</span>
            </dd>
          </div>
        </dl>
      </div>
      {isDiscountTooHigh && (
        <p id="document-discount-error" role="alert" className="pt-2 text-right text-sm font-medium text-destructive">
          La remise dépasse le total brut HT.
        </p>
      )}
      <div className="flex flex-wrap items-center justify-end gap-2.5 pt-3.5">{children}</div>
    </div>
  );
}

const QUICK_DISCOUNTS = [0, 5, 10, 15] as const;

function DiscountPopover({
  subtotal,
  discount,
  onDiscountChange,
  isTooHigh,
  disabled,
}: Pick<FiscalSummaryCardProps, "discount" | "onDiscountChange" | "disabled"> & { subtotal: number; isTooHigh: boolean }) {
  const amountFor = (percent: number) => Math.round((subtotal * percent) / 100);
  const share = subtotal > 0 && discount > 0 && !isTooHigh ? (discount / subtotal) * 100 : null;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" aria-invalid={isTooHigh || undefined} aria-describedby={isTooHigh ? "document-discount-error" : undefined}>
          <Tag /> Remise <ChevronUp className="size-4 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-[320px] space-y-4">
        <PopoverHeading title="Remise sur le total" hint="Déduite du total brut, avant les taxes." className="pb-0" />
        <QuickChoices
          label="Remise en pourcentage"
          options={QUICK_DISCOUNTS.map((percent) => ({
            value: percent,
            label: percent === 0 ? "Sans" : `${percent}\u00a0%`,
            disabled: percent > 0 && subtotal <= 0,
          }))}
          value={QUICK_DISCOUNTS.find((percent) => (percent === 0 ? discount === 0 : discount > 0 && discount === amountFor(percent))) ?? null}
          onChange={(percent) => onDiscountChange(amountFor(percent))}
          disabled={disabled}
        />
        <FieldRow
          id="document-discount"
          label="Montant en FCFA"
          error={isTooHigh ? "La remise dépasse le total brut HT." : null}
          hint={share === null ? undefined : `Soit ${formatTaxRate(share)} du total brut.`}
        >
          {(aria) => <NumberField {...aria} value={discount} onValueChange={onDiscountChange} emptyWhenZero placeholder="0" className="text-right tabular-nums" disabled={disabled} />}
        </FieldRow>
      </PopoverContent>
    </Popover>
  );
}
