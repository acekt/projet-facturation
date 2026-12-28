"use client";

import * as React from "react";
import { Check, Send, Eye, Save, Loader2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@workspace/ui/components/card";
import { Button } from "@workspace/ui/components/button";
import { Checkbox } from "@workspace/ui/components/checkbox";
import { NumberField } from "@/components/features/common/NumberField";
import { formatCurrency } from "@/lib/utils";
import { formatTaxRate } from "@/lib/utils/tax-rate";

interface FiscalSummaryCardProps {
  subtotal: number;
  discount: number;
  onDiscountChange: (discount: number) => void;
  netHT: number;
  cssAmount: number;
  taxBase: number;
  tpsAmount: number;
  tvaAmount: number;
  total: number;
  cssRate?: number;
  tpsRate?: number;
  tvaRate?: number;
  applyCss?: boolean;
  onApplyCssChange?: (checked: boolean) => void;
  applyTps?: boolean;
  onApplyTpsChange?: (checked: boolean) => void;
  applyTva?: boolean;
  onApplyTvaChange?: (checked: boolean) => void;
  /** Document verrouillé (converti, émis) ou enregistrement en cours. */
  isSubmitting: boolean;
  /** Enregistrement réellement en cours ; par défaut, `isSubmitting`. */
  isSaving?: boolean;
  canPreview: boolean;
  onPreview: () => void;
  onSave: () => Promise<void>;
  saveLabel: string;
  /** « send » : le document est émis ; « save » : il est seulement enregistré. */
  saveKind?: "send" | "save";
  onSaveDraft?: () => Promise<void>;
  saveDraftLabel?: string;
}

export function FiscalSummaryCard({
  subtotal,
  discount,
  onDiscountChange,
  netHT,
  cssAmount,
  taxBase,
  tpsAmount,
  tvaAmount,
  total,
  cssRate = 1,
  tpsRate = 9.5,
  tvaRate = 18,
  applyCss = true,
  onApplyCssChange,
  applyTps = false,
  onApplyTpsChange,
  applyTva = true,
  onApplyTvaChange,
  isSubmitting,
  isSaving = isSubmitting,
  canPreview,
  onPreview,
  onSave,
  saveLabel,
  saveKind = "send",
  onSaveDraft,
  saveDraftLabel = "Enregistrer le brouillon",
}: FiscalSummaryCardProps) {
  const effectiveCssRate = cssRate || 1;
  const effectiveTpsRate = tpsRate || 9.5;
  const effectiveTvaRate = tvaRate || 18;
  const isDiscountTooHigh = discount > 0 && discount > subtotal;
  const notApplied = <span className="text-muted-foreground">Non appliquée</span>;

  return (
    <Card className="bg-card border-border sticky top-0 gap-4">
      <CardHeader>
        <CardTitle className="text-foreground font-semibold text-base">
          Récapitulatif financier
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          <div className="flex justify-between text-sm">
            <span className="text-muted-foreground">Total brut HT</span>
            <span className="text-foreground font-medium text-right tabular-nums">
              {formatCurrency(subtotal)}
            </span>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-sm items-center gap-3">
              <label htmlFor="document-discount" className="text-muted-foreground">Remise commerciale</label>
              <NumberField
                id="document-discount"
                className="w-32 h-8 text-right tabular-nums text-sm"
                value={discount}
                onValueChange={onDiscountChange}
                disabled={isSubmitting}
                aria-invalid={isDiscountTooHigh || undefined}
                aria-describedby={isDiscountTooHigh ? "document-discount-error" : undefined}
              />
            </div>
            {isDiscountTooHigh && (
              <p id="document-discount-error" className="text-xs font-medium text-destructive text-right">
                La remise dépasse le total brut HT.
              </p>
            )}
          </div>

          <div className="pt-2 border-t border-border/50">
            <div className="flex justify-between text-sm font-semibold">
              <span>Net HT</span>
              <span className="text-right tabular-nums">{formatCurrency(netHT)}</span>
            </div>
          </div>

          <div className="pt-1 space-y-2">
            <p className="text-xs font-semibold text-muted-foreground">
              Taxes applicables
            </p>

            <div className={`flex justify-between items-center text-xs ${!applyCss ? "opacity-60" : ""}`}>
              <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground transition-colors">
                <Checkbox
                  checked={applyCss}
                  onCheckedChange={(v) => onApplyCssChange?.(Boolean(v))}
                  disabled={isSubmitting || !onApplyCssChange}
                  className="h-3.5 w-3.5"
                />
                <span>CSS ({formatTaxRate(effectiveCssRate)})</span>
              </label>
              <span className="text-foreground text-right tabular-nums">
                {applyCss ? formatCurrency(cssAmount) : notApplied}
              </span>
            </div>

            <div className="pt-1 border-t border-dashed border-border/30">
              <div className="flex justify-between text-xs font-medium">
                <span className="text-muted-foreground">Base taxable</span>
                <span className="text-right tabular-nums">{formatCurrency(taxBase)}</span>
              </div>
            </div>

            <div className={`flex justify-between items-center text-xs ${!applyTps ? "opacity-60" : ""}`}>
              <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground transition-colors">
                <Checkbox
                  checked={applyTps}
                  onCheckedChange={(v) => onApplyTpsChange?.(Boolean(v))}
                  disabled={isSubmitting || !onApplyTpsChange}
                  className="h-3.5 w-3.5"
                />
                <span>TPS ({formatTaxRate(effectiveTpsRate)})</span>
              </label>
              <span className="text-foreground text-right tabular-nums">
                {applyTps ? formatCurrency(tpsAmount) : notApplied}
              </span>
            </div>

            <div className={`flex justify-between items-center text-xs ${!applyTva ? "opacity-60" : ""}`}>
              <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground transition-colors">
                <Checkbox
                  checked={applyTva}
                  onCheckedChange={(v) => onApplyTvaChange?.(Boolean(v))}
                  disabled={isSubmitting || !onApplyTvaChange}
                  className="h-3.5 w-3.5"
                />
                <span>TVA ({formatTaxRate(effectiveTvaRate)})</span>
              </label>
              <span className="text-foreground text-right tabular-nums">
                {applyTva ? formatCurrency(tvaAmount) : notApplied}
              </span>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-border">
          <div className="flex flex-wrap justify-between items-center gap-x-3">
            <span className="text-foreground font-bold whitespace-nowrap">Total TTC</span>
            <span className="ml-auto text-2xl font-bold text-primary text-right tabular-nums whitespace-nowrap">
              {formatCurrency(total)}
            </span>
          </div>
        </div>

        <div className="pt-4 space-y-3">
          <Button
            variant="outline"
            className="w-full h-10 gap-2 bg-secondary cursor-pointer"
            onClick={onPreview}
            disabled={isSaving || !canPreview}
          >
            <Eye className="w-4 h-4" />
            Aperçu
          </Button>

          {onSaveDraft && (
            <Button
              variant="outline"
              className="w-full h-10 gap-2 cursor-pointer"
              onClick={onSaveDraft}
              disabled={isSubmitting}
            >
              <Save className="w-4 h-4" />
              {saveDraftLabel}
            </Button>
          )}

          <Button
            onClick={onSave}
            className="w-full bg-primary hover:bg-primary/90 text-primary-foreground h-10 transition-all cursor-pointer"
            disabled={isSubmitting}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : saveKind === "save" ? (
              <Check className="w-4 h-4 mr-2" />
            ) : (
              <Send className="w-4 h-4 mr-2" />
            )}
            {isSaving ? "Enregistrement…" : saveLabel}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
