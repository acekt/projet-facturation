"use client"

import * as React from "react"
import { Plus, Trash2, AlertCircle, Info } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import { Textarea } from "@workspace/ui/components/textarea"
import { Checkbox } from "@workspace/ui/components/checkbox"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { cn, formatCurrency } from "@/lib/utils"
import type { Invoice } from "@/lib/store"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { NumberField } from "@/components/features/common/NumberField"
import type { OverpaymentChoice } from "@/lib/utils/credit-note-status"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { formatTaxRate } from "@/lib/utils/tax-rate"

const DEFAULT_CREDIT_NOTE_REASONS = [
  "Erreur de facturation sur le prix",
  "Erreur de facturation sur la quantité",
  "Retour de marchandises ou d'équipements",
  "Remise commerciale accordée après facturation",
  "Annulation partielle ou totale de prestation",
  "Remboursement d'un trop-perçu client",
]

export interface CreditLineDraft {
  id: string
  description: string
  quantity: number
  unitPrice: number
  serviceId?: string | null
}

interface CreditNoteFormBodyProps {
  initialInvoice?: Invoice | null
  activeInvoice: Invoice | null
  eligibleInvoices: Invoice[]
  selectedInvoiceId: string
  onInvoiceSelect: (id: string) => void
  maxRefundableTtc: number
  /** Déjà payé et reste dû sur la facture, avoirs antérieurs déduits (ADR-0106). */
  paidAmount: number
  remainingBeforeCredit: number
  overpaymentChoice: OverpaymentChoice
  onOverpaymentChoiceChange: (choice: OverpaymentChoice) => void
  reason: string
  onReasonChange: (val: string) => void
  lines: CreditLineDraft[]
  onUpdateLine: (index: number, patch: Partial<CreditLineDraft>) => void
  onAddLine: () => void
  onRemoveLine: (index: number) => void
  onAdjustToRemaining?: () => void
  onRestoreOriginalLines?: () => void
  computedTotals: {
    subtotal: number
    tpsAmount: number
    cssAmount: number
    tvaAmount: number
    total: number
  }
  settings: {
    tpsRate?: number
    cssRate?: number
    tvaRate?: number
  }
  applyCss?: boolean
  onApplyCssChange?: (checked: boolean) => void
  applyTps?: boolean
  onApplyTpsChange?: (checked: boolean) => void
  applyTva?: boolean
  onApplyTvaChange?: (checked: boolean) => void
  isExceedingCeiling: boolean
  /** Remettre les articles en stock ; absent si la facture n'a aucun article suivi. */
  restock?: boolean
  onRestockChange?: (checked: boolean) => void
  /** Lignes à compléter, signalées sous le champ concerné. */
  invalidLineIds?: ReadonlySet<string>
}

const OVERPAYMENT_CHOICES: readonly { value: OverpaymentChoice; label: string }[] = [
  { value: "refund", label: "À rembourser au client" },
  { value: "credit", label: "À garder en crédit" },
]

export function CreditNoteFormBody({
  initialInvoice,
  activeInvoice,
  eligibleInvoices,
  selectedInvoiceId,
  onInvoiceSelect,
  maxRefundableTtc,
  paidAmount,
  remainingBeforeCredit,
  overpaymentChoice,
  onOverpaymentChoiceChange,
  reason,
  onReasonChange,
  lines,
  onUpdateLine,
  onAddLine,
  onRemoveLine,
  onAdjustToRemaining,
  onRestoreOriginalLines,
  computedTotals,
  settings,
  applyCss = true,
  onApplyCssChange,
  applyTps = false,
  onApplyTpsChange,
  applyTva = true,
  onApplyTvaChange,
  isExceedingCeiling,
  restock = true,
  onRestockChange,
  invalidLineIds,
}: CreditNoteFormBodyProps) {
  const overpayment = Math.max(0, computedTotals.total - remainingBeforeCredit)
  return (
    <div className="space-y-4 py-1">
      {!initialInvoice ? (
        <div className="space-y-2">
          <Label htmlFor="cn-invoice" className="text-muted-foreground">Facture concernée <span className="text-destructive">*</span></Label>
          <Select value={selectedInvoiceId} onValueChange={onInvoiceSelect}>
            <SelectTrigger id="cn-invoice" className="bg-secondary/50 border-border truncate max-w-full">
              <SelectValue placeholder="Sélectionner une facture..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border max-w-[90vw] sm:max-w-[650px]">
              {eligibleInvoices.map((inv) => (
                <SelectItem key={inv.id} value={inv.id} className="truncate">
                  {displayDocumentNumber(inv.number)} — {inv.clientName} ({formatCurrency(inv.total)})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {eligibleInvoices.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Aucune facture ne peut recevoir d&apos;avoir : seules les factures émises, non annulées et pas encore entièrement créditées sont proposées.
            </p>
          )}
        </div>
      ) : (
        <div className="p-3 rounded-lg bg-secondary/50 border border-border flex items-center justify-between gap-2 text-sm">
          <div className="truncate min-w-0">
            <span className="font-mono font-semibold text-foreground">{displayDocumentNumber(initialInvoice.number)}</span>
            <span className="text-muted-foreground ml-2 truncate">• {initialInvoice.clientName}</span>
          </div>
          <span className="font-semibold tabular-nums shrink-0">{formatCurrency(initialInvoice.total)}</span>
        </div>
      )}

      {activeInvoice && (
        <div className="space-y-2.5">
          <dl className="grid grid-cols-3 gap-3 text-xs px-3 py-2.5 rounded-lg bg-secondary/60 border border-border">
            <div>
              <dt className="text-muted-foreground">Déjà payé</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(paidAmount)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Reste à payer</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(remainingBeforeCredit)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Avoir possible jusqu&apos;à</dt>
              <dd className="font-semibold tabular-nums">{formatCurrency(maxRefundableTtc)}</dd>
            </div>
          </dl>

          {overpayment === 0 ? (
            <p className="p-3 rounded-lg bg-primary/5 border border-primary/20 text-xs flex items-start gap-2.5">
              <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
              <span>Cet avoir réduit ce que le client doit encore. Aucune somme ne sort de la caisse.</span>
            </p>
          ) : (
            <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs space-y-2.5">
              <p className="flex items-start gap-2.5 text-amber-900 dark:text-amber-200">
                <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Le client aura payé <strong className="tabular-nums">{formatCurrency(overpayment)}</strong> en trop. Que voulez-vous en faire ?
                </span>
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2" role="group" aria-label="Que faire du trop-perçu">
                {OVERPAYMENT_CHOICES.map((choice) => (
                  <button
                    key={choice.value}
                    type="button"
                    aria-pressed={overpaymentChoice === choice.value}
                    onClick={() => onOverpaymentChoiceChange(choice.value)}
                    className={cn(
                      "rounded-md border px-3 py-2 text-xs font-medium cursor-pointer transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                      overpaymentChoice === choice.value ? "bg-primary text-primary-foreground border-primary" : "bg-card text-foreground border-border hover:bg-secondary"
                    )}
                  >
                    {choice.label}
                  </button>
                ))}
              </div>
              <p className="text-muted-foreground">
                L&apos;argent n&apos;est rendu qu&apos;au moment où un administrateur choisit « Rembourser le client » dans la liste des avoirs.
              </p>
            </div>
          )}
        </div>
      )}

      {activeInvoice && (<>
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="cn-reason" className="text-muted-foreground">Motif de l&apos;avoir <span className="text-destructive">*</span></Label>
          <span className="text-[11px] text-muted-foreground">Choisir un motif ou l&apos;écrire</span>
        </div>
        <EditableSelect
          aria-label="Motifs enregistrés"
          groupKey="credit_note_reason"
          value={reason}
          onChange={onReasonChange}
          defaultOptions={DEFAULT_CREDIT_NOTE_REASONS}
          placeholder="Choisir un motif enregistré"
          addPlaceholder="Nouveau motif d'avoir..."
        />
        <Textarea
          id="cn-reason"
          value={reason}
          onChange={(e) => onReasonChange(e.target.value)}
          placeholder="Préciser le motif : il figure sur l'avoir remis au client"
          rows={2}
          maxLength={1000}
          className="bg-secondary/50 border-border"
        />
      </div>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Lignes de l&apos;avoir (montants HT)</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            {onAdjustToRemaining && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onAdjustToRemaining}
                className="h-7 text-xs gap-1 text-primary hover:text-primary cursor-pointer"
                title="Remplace les lignes par une seule, du montant encore possible"
              >
                Tout créditer
              </Button>
            )}
            {onRestoreOriginalLines && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={onRestoreOriginalLines}
                className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground cursor-pointer"
                title="Reprend les lignes de la facture"
              >
                Lignes de la facture
              </Button>
            )}
            <Button type="button" variant="outline" size="sm" onClick={onAddLine} className="h-7 text-xs gap-1">
              <Plus className="w-3.5 h-3.5" /> Ajouter une ligne
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-12 gap-2 px-2 text-[11px] text-muted-foreground" aria-hidden="true">
          <span className="col-span-6">Désignation</span>
          <span className="col-span-2 text-right">Quantité</span>
          <span className="col-span-3 text-right">Prix unitaire HT</span>
        </div>
        <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
          {lines.map((line, index) => (
            <div key={line.id} className="grid grid-cols-12 gap-2 items-center bg-secondary/30 p-2 rounded-lg border border-border">
              <div className="col-span-6">
                <Input
                  aria-label={`Désignation, ligne ${index + 1}`}
                  aria-invalid={invalidLineIds?.has(line.id) && !line.description.trim() ? true : undefined}
                  value={line.description}
                  onChange={(e) => onUpdateLine(index, { description: e.target.value })}
                  placeholder="Désignation"
                  className="h-8 text-xs bg-card"
                />
              </div>
              <div className="col-span-2">
                <NumberField
                  decimals
                  aria-label={`Quantité, ligne ${index + 1}`}
                  aria-invalid={invalidLineIds?.has(line.id) && !(line.quantity > 0) ? true : undefined}
                  value={line.quantity}
                  onValueChange={(quantity) => onUpdateLine(index, { quantity })}
                  className="h-8 text-xs bg-card tabular-nums text-right"
                />
              </div>
              <div className="col-span-3">
                <NumberField
                  aria-label={`Prix unitaire HT, ligne ${index + 1}`}
                  aria-invalid={invalidLineIds?.has(line.id) && !(line.unitPrice > 0) ? true : undefined}
                  value={line.unitPrice}
                  onValueChange={(unitPrice) => onUpdateLine(index, { unitPrice })}
                  className="h-8 text-xs bg-card tabular-nums text-right"
                />
              </div>
              <div className="col-span-1 flex justify-end">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  disabled={lines.length <= 1}
                  onClick={() => onRemoveLine(index)}
                  aria-label={`Supprimer la ligne ${index + 1}`}
                  title="Supprimer la ligne"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {onRestockChange && (
        <label className="flex items-start gap-2.5 rounded-lg border border-border p-3 text-sm cursor-pointer">
          <Checkbox checked={restock} onCheckedChange={(v) => onRestockChange(v === true)} className="mt-0.5" />
          <span>
            Remettre les articles en stock
            <span className="block text-xs text-muted-foreground">
              Décochez pour une remise ou une erreur de prix : le client garde la marchandise.
            </span>
          </span>
        </label>
      )}

      <div className="p-3 rounded-xl bg-secondary/40 border border-border space-y-2 text-sm">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>Sous-total HT</span>
          <span className="tabular-nums font-medium text-foreground">{formatCurrency(computedTotals.subtotal)}</span>
        </div>

        <div className={`flex justify-between items-center text-xs ${!applyCss ? "opacity-60" : ""}`}>
          <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground">
            <Checkbox
              checked={applyCss}
              onCheckedChange={(v) => onApplyCssChange?.(Boolean(v))}
              disabled={!onApplyCssChange}
              className="h-3.5 w-3.5"
            />
            <span>CSS ({formatTaxRate(settings.cssRate || 1)})</span>
          </label>
          <span className="tabular-nums text-foreground">{applyCss ? formatCurrency(computedTotals.cssAmount) : "0 FCFA"}</span>
        </div>

        <div className={`flex justify-between items-center text-xs ${!applyTps ? "opacity-60" : ""}`}>
          <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground">
            <Checkbox
              checked={applyTps}
              onCheckedChange={(v) => onApplyTpsChange?.(Boolean(v))}
              disabled={!onApplyTpsChange}
              className="h-3.5 w-3.5"
            />
            <span>TPS ({formatTaxRate(settings.tpsRate || 9.5)})</span>
          </label>
          <span className="tabular-nums text-foreground">{applyTps ? formatCurrency(computedTotals.tpsAmount) : "0 FCFA"}</span>
        </div>

        <div className={`flex justify-between items-center text-xs ${!applyTva ? "opacity-60" : ""}`}>
          <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground">
            <Checkbox
              checked={applyTva}
              onCheckedChange={(v) => onApplyTvaChange?.(Boolean(v))}
              disabled={!onApplyTvaChange}
              className="h-3.5 w-3.5"
            />
            <span>TVA ({formatTaxRate(settings.tvaRate || 18)})</span>
          </label>
          <span className="tabular-nums text-foreground">
            {applyTva ? formatCurrency(computedTotals.tvaAmount) : "0 FCFA"}
          </span>
        </div>

        <div className="flex justify-between font-bold text-foreground pt-1.5 border-t border-border/60">
          <span>Total TTC de l&apos;avoir</span>
          <span className="tabular-nums text-primary">{formatCurrency(computedTotals.total)}</span>
        </div>
        {isExceedingCeiling && (
          <div className="flex items-center justify-between gap-2 text-xs text-destructive pt-1.5 border-t border-destructive/20">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>L&apos;avoir ne peut pas dépasser {formatCurrency(maxRefundableTtc)}.</span>
            </div>
            {onAdjustToRemaining && (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={onAdjustToRemaining}
                className="h-6 text-[11px] px-2.5 shrink-0 cursor-pointer shadow-xs"
              >
                Ramener au maximum
              </Button>
            )}
          </div>
        )}
      </div>
      </>)}
    </div>
  )
}

