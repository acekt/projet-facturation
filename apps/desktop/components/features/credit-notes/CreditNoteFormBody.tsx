"use client"

import * as React from "react"
import { ChevronDown, FileText, Info, Plus, TriangleAlert, X } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconBubble, InitialsAvatar } from "@workspace/ui/components/icon-tile"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"
import { DetailsNote, DetailsSection, FactStrip } from "@/components/features/common/DetailsDialog"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { FieldRow } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
import { QuantityField } from "@/components/features/common/QuantityField"
import { QuickChoices } from "@/components/features/common/QuickChoices"
import { SearchPicker } from "@/components/features/common/SearchPicker"
import { SwitchRow } from "@/components/features/common/SwitchRow"
import { TaxesPopover } from "@/components/features/common/TaxesPopover"
import type { Invoice } from "@/lib/store"
import { cn, formatCurrency, formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import type { OverpaymentChoice } from "@/lib/utils/credit-note-status"
import { formatDayInWords } from "@/lib/utils/date-time"
import { appliedTaxNames, type TaxFlags } from "@/lib/utils/document-draft"
import { displayDocumentNumber, documentTitle } from "@/lib/utils/document-number"
import { listInWords } from "@/lib/utils/french"
import { matchesSearch } from "@/lib/utils/text"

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

/** Ce qui manque à une ligne commencée, ou `null`. Une ligne vide est ignorée à l'émission. */
export function creditLineProblem(line: CreditLineDraft): string | null {
  const hasDescription = Boolean(line.description.trim())
  if (!hasDescription && !(line.unitPrice > 0)) return null
  const missing = [!hasDescription && "la désignation", !(line.quantity > 0) && "la quantité", !(line.unitPrice > 0) && "le prix unitaire"]
  const names = listInWords(missing.filter((name): name is string => Boolean(name)))
  return names ? `Indiquez ${names}.` : null
}

interface CreditNoteFormBodyProps {
  /** Avoir ouvert depuis une facture : elle est affichée, sans pouvoir en changer. */
  isInvoiceFixed: boolean
  activeInvoice: Invoice | null
  eligibleInvoices: Invoice[]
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
  onAdjustToRemaining: () => void
  /** Absent si la facture n'a pas de détail (anciennes factures). */
  onRestoreOriginalLines?: () => void
  computedTotals: { netHT: number; taxBase: number; tpsAmount: number; cssAmount: number; tvaAmount: number; total: number }
  rates: { tpsRate: number; cssRate: number; tvaRate: number }
  taxes: TaxFlags
  onTaxesChange: (taxes: TaxFlags) => void
  /** Remettre les articles en stock ; absent si la facture n'a aucun article suivi. */
  restock: boolean
  onRestockChange?: (checked: boolean) => void
  /** Vrai après une émission refusée : le motif et les lignes à compléter sont signalés. */
  showErrors: boolean
  disabled: boolean
}

const OVERPAYMENT_CHOICES: readonly { value: OverpaymentChoice; label: string }[] = [
  { value: "refund", label: "À rembourser au client" },
  { value: "credit", label: "À garder en crédit" },
]

const DEDUCTED_TEXT = "Cet avoir réduit ce que le client doit encore. Aucune somme ne sort de la caisse."

const matchesInvoice = (invoice: Invoice, query: string) => matchesSearch(query, displayDocumentNumber(invoice.number), invoice.clientName)

const LINE_GRID = "grid grid-cols-[minmax(0,1fr)_--spacing(30.5)_--spacing(29.5)_--spacing(26)_--spacing(9)] items-center gap-x-3"

/** Contenu de la fenêtre « Nouvel avoir » : la facture, l'effet de l'avoir, son motif, ses lignes (ADR-0109). */
export function CreditNoteFormBody({
  isInvoiceFixed,
  activeInvoice,
  eligibleInvoices,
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
  rates,
  taxes,
  onTaxesChange,
  restock,
  onRestockChange,
  showErrors,
  disabled,
}: CreditNoteFormBodyProps) {
  // Au-delà du maximum, l'avoir n'est pas émis : la somme annoncée reste celle qui est possible.
  const overpayment = Math.max(0, Math.min(computedTotals.total, maxRefundableTtc) - remainingBeforeCredit)
  const taxNames = appliedTaxNames(taxes)
  return (
    <>
      <CreditedInvoice isFixed={isInvoiceFixed} invoice={activeInvoice} choices={eligibleInvoices} onSelect={onInvoiceSelect} disabled={disabled} />

      {activeInvoice && (
        <>
          <FactStrip
            facts={[
              { label: "Déjà payé", value: formatCurrency(paidAmount) },
              { label: "Reste à payer", value: formatCurrency(remainingBeforeCredit) },
              { label: "Avoir possible jusqu'à", value: formatCurrency(maxRefundableTtc) },
            ]}
          />

          {maxRefundableTtc <= remainingBeforeCredit ? (
            <DetailsNote icon={Info}>{DEDUCTED_TEXT}</DetailsNote>
          ) : (
            // Même hauteur avec ou sans trop-perçu : les lignes ne se déplacent pas pendant qu'on tape un montant.
            <div className="space-y-3 rounded-2xl border border-border p-4">
              {overpayment === 0 ? (
                <DetailsNote icon={Info}>{DEDUCTED_TEXT}</DetailsNote>
              ) : (
                <DetailsNote icon={TriangleAlert} tone="ambre">
                  Le client aura payé <strong className="tabular-nums">{formatCurrency(overpayment)}</strong> en trop. Que voulez-vous en faire&nbsp;?
                </DetailsNote>
              )}
              <QuickChoices
                label="Que faire du trop-perçu"
                options={OVERPAYMENT_CHOICES}
                value={overpaymentChoice}
                onChange={onOverpaymentChoiceChange}
                disabled={disabled || overpayment === 0}
              />
              <p className="text-sm text-pretty text-muted-foreground">
                {overpaymentChoice === "credit"
                  ? "Cette somme reste au crédit du client. Un administrateur peut encore la lui rembourser depuis la liste des avoirs."
                  : "L'argent n'est rendu qu'au moment où un administrateur choisit «\u00a0Rembourser le client\u00a0» dans la liste des avoirs."}
              </p>
            </div>
          )}

          <FieldRow
            id="cn-reason"
            label="Motif"
            required
            hint="Il figure sur l'avoir remis au client."
            error={showErrors && !reason.trim() ? "Indiquez le motif de l'avoir." : null}
            action={
              <EditableSelect
                groupKey="credit_note_reason"
                value={reason}
                onChange={onReasonChange}
                defaultOptions={DEFAULT_CREDIT_NOTE_REASONS}
                addPlaceholder="Nouveau motif"
                trigger={
                  <Button type="button" variant="link" size="sm" disabled={disabled} className="h-auto px-0 has-[>svg]:px-0">
                    Motifs enregistrés <ChevronDown />
                  </Button>
                }
              />
            }
          >
            {(aria) => (
              <Textarea {...aria} value={reason} onChange={(e) => onReasonChange(e.target.value)} rows={2} maxLength={1000} className="max-h-36 min-h-17" disabled={disabled} />
            )}
          </FieldRow>

          <DetailsSection
            title="Lignes de l'avoir"
            action={
              <div className="flex flex-wrap justify-end gap-x-5 gap-y-1">
                <Button
                  type="button"
                  variant="link"
                  size="sm"
                  onClick={onAdjustToRemaining}
                  disabled={disabled}
                  title="Remplace les lignes par une seule, du montant encore possible"
                  className="h-auto px-0"
                >
                  Tout créditer
                </Button>
                {onRestoreOriginalLines && (
                  <Button type="button" variant="link" size="sm" onClick={onRestoreOriginalLines} disabled={disabled} title="Remet les lignes de la facture" className="h-auto px-0">
                    Lignes de la facture
                  </Button>
                )}
              </div>
            }
          >
            <div aria-hidden="true" className={cn(LINE_GRID, "border-b border-border pb-2 text-xs font-semibold text-muted-foreground")}>
              <span>Désignation</span>
              <span>Quantité</span>
              <span className="pr-3.5 text-right">Prix unitaire</span>
              <span className="text-right">Montant HT</span>
            </div>
            <ol className="divide-y divide-border">
              {lines.map((line, index) => (
                <CreditLine
                  key={line.id}
                  line={line}
                  number={index + 1}
                  problem={showErrors ? creditLineProblem(line) : null}
                  onUpdate={(patch) => onUpdateLine(index, patch)}
                  onRemove={lines.length > 1 ? () => onRemoveLine(index) : undefined}
                  disabled={disabled}
                />
              ))}
            </ol>
            <Button type="button" variant="soft" onClick={onAddLine} disabled={disabled} className="mt-3">
              <Plus /> Ajouter une ligne
            </Button>
          </DetailsSection>

          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 border-t border-border pt-4">
            <TaxesPopover
              idPrefix="cn"
              title="Taxes de cet avoir"
              hint="Celles de la facture d'origine, aux mêmes taux."
              totals={computedTotals}
              rates={rates}
              taxes={taxes}
              onTaxesChange={onTaxesChange}
              disabled={disabled}
            />
            <dl className="w-full max-w-82.5 min-w-65 flex-1 space-y-1 text-sm">
              <TotalLine label="Total hors taxes" amount={computedTotals.netHT} />
              <TotalLine label={taxNames || "Aucune taxe"} amount={computedTotals.cssAmount + computedTotals.tpsAmount + computedTotals.tvaAmount} />
            </dl>
          </div>

          {onRestockChange && (
            <div className="rounded-2xl border border-border bg-surface-sunken p-4">
              <SwitchRow
                id="cn-restock"
                label="Remettre les articles en stock"
                hint="À désactiver pour une remise ou une erreur de prix&nbsp;: le client garde la marchandise."
                checked={restock}
                onCheckedChange={onRestockChange}
                disabled={disabled}
              />
            </div>
          )}
        </>
      )}
    </>
  )
}

function TotalLine({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-muted-foreground">
      <dt>{label}</dt>
      <dd className="font-semibold whitespace-nowrap text-foreground tabular-nums">{formatNumberOnly(amount)}</dd>
    </div>
  )
}

/** Facture concernée : une carte. Quand elle est à choisir, la carte ouvre la recherche. */
function CreditedInvoice({
  isFixed,
  invoice,
  choices,
  onSelect,
  disabled,
}: {
  isFixed: boolean
  invoice: Invoice | null
  choices: Invoice[]
  onSelect: (id: string) => void
  disabled: boolean
}) {
  const today = getLocalTodayIso()
  const issued = (inv: Invoice) => `${documentTitle("Facture", inv.number)} du ${formatDayInWords(inv.date, today, "long")}`
  if (invoice && isFixed) {
    return (
      <div className="flex items-center gap-3.5 rounded-2xl border border-border p-3.5">
        <InitialsAvatar name={invoice.clientName} className="size-11" />
        <InvoiceSummary title={invoice.clientName} hint={issued(invoice)} />
        <span className="shrink-0 text-base font-bold tabular-nums">{formatCurrency(invoice.total)}</span>
      </div>
    )
  }
  return (
    <SearchPicker
      modal
      label="Rechercher une facture"
      items={choices}
      keyOf={(inv) => inv.id}
      matches={matchesInvoice}
      onSelect={(inv) => onSelect(inv.id)}
      empty={(query) =>
        query
          ? `Aucune facture trouvée pour «\u00a0${query}\u00a0».`
          : "Aucune facture ne peut recevoir d'avoir\u00a0: seules les factures émises, non annulées et pas encore entièrement créditées sont proposées."
      }
      renderItem={(inv) => (
        <>
          <InitialsAvatar name={inv.clientName} className="size-9 rounded-md" />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold">{inv.clientName}</span>
            <span className="block truncate text-xs text-muted-foreground">{issued(inv)}</span>
          </span>
          <span className="shrink-0 font-semibold tabular-nums">{formatCurrency(inv.total)}</span>
        </>
      )}
      trigger={
        <button
          type="button"
          id="cn-invoice"
          disabled={disabled}
          className={cn(
            "group flex min-h-18 w-full items-center gap-3.5 rounded-2xl border p-3.5 text-left transition-colors focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ring enabled:cursor-pointer enabled:hover:border-primary enabled:hover:bg-surface-hover",
            invoice ? "border-border" : "border-dashed border-input"
          )}
        >
          {invoice ? <InitialsAvatar name={invoice.clientName} className="size-11" /> : <IconBubble icon={FileText} className="size-11" />}
          <InvoiceSummary
            title={invoice ? invoice.clientName : "Choisir la facture concernée"}
            hint={invoice ? issued(invoice) : "Par numéro ou par nom de client"}
            action={invoice ? "Changer de facture" : undefined}
          />
          {invoice && <span className="shrink-0 text-base font-bold tabular-nums">{formatCurrency(invoice.total)}</span>}
          <ChevronDown aria-hidden="true" className="size-4.5 shrink-0 text-muted-foreground" />
        </button>
      }
    />
  )
}

function InvoiceSummary({ title, hint, action }: { title: string; hint: string; action?: string }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-base font-bold tracking-[-0.01em]">{title}</span>
      <span className="flex min-w-0 gap-2.5 text-sm">
        {action && <span className="shrink-0 font-semibold text-primary underline-offset-4 group-hover:underline">{action}</span>}
        <span className="min-w-0 truncate text-muted-foreground">{hint}</span>
      </span>
    </span>
  )
}

function CreditLine({
  line,
  number,
  problem,
  onUpdate,
  onRemove,
  disabled,
}: {
  line: CreditLineDraft
  number: number
  problem: string | null
  onUpdate: (patch: Partial<CreditLineDraft>) => void
  /** Absent pour la dernière ligne : un avoir en garde toujours une. */
  onRemove?: () => void
  disabled: boolean
}) {
  const problemId = `cn-line-${line.id}-error`
  const invalid = (isMissing: boolean) => (problem && isMissing ? { "aria-invalid": true as const, "aria-describedby": problemId } : {})
  return (
    <li className="py-2.5">
      <div className={LINE_GRID}>
        <Input
          aria-label={`Désignation, ligne ${number}`}
          value={line.description}
          onChange={(e) => onUpdate({ description: e.target.value })}
          placeholder="Désignation"
          title={line.description}
          maxLength={1000}
          autoComplete="off"
          disabled={disabled}
          {...invalid(!line.description.trim())}
        />
        <QuantityField line={number} value={line.quantity} decimals disabled={disabled} onChange={(quantity) => onUpdate({ quantity })} {...invalid(!(line.quantity > 0))} />
        <NumberField
          aria-label={`Prix unitaire HT, ligne ${number}`}
          value={line.unitPrice}
          onValueChange={(unitPrice) => onUpdate({ unitPrice })}
          className="text-right tabular-nums"
          disabled={disabled}
          {...invalid(!(line.unitPrice > 0))}
        />
        <span className="text-right font-bold whitespace-nowrap tabular-nums">{formatNumberOnly(Math.round(line.quantity * line.unitPrice))}</span>
        {onRemove && !disabled && (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onRemove}
            aria-label={`Supprimer la ligne ${number}`}
            title="Supprimer la ligne"
            className="text-muted-foreground hover:bg-corail-soft hover:text-corail-ink"
          >
            <X />
          </Button>
        )}
      </div>
      {problem && (
        <p id={problemId} role="alert" className="pt-1.5 text-sm font-medium text-destructive">
          {problem}
        </p>
      )}
    </li>
  )
}
