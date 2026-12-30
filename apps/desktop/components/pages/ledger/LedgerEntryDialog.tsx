"use client"

import * as React from "react"
import { ArrowDownLeft, ArrowUpRight, ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { Input } from "@workspace/ui/components/input"
import { Textarea } from "@workspace/ui/components/textarea"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow"
import { FormDialog } from "@/components/features/common/FormDialog"
import { NumberField } from "@/components/features/common/NumberField"
import { SegmentedControl } from "@/components/features/common/SegmentedControl"
import { ledgerEntryCreateSchema, type LedgerEntryCreateRequest } from "@/lib/validations"
import { createLedgerEntryAction } from "@/app/actions/ledger.actions"
import { DEFAULT_PAYMENT_METHODS } from "@/lib/constants/payment-methods"
import { getLocalTodayIso } from "@/lib/utils"
import { describeActionError } from "@/lib/utils/action-error"
import {
  defaultLedgerCategory,
  EXPENSE_CATEGORIES,
  generateLedgerReference,
  INCOME_CATEGORIES,
  type LedgerType,
} from "@/lib/utils/ledger"
import { PROOF_ACCEPT, PROOF_HINT, readProofImage } from "@/lib/utils/proof-image"
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository"

interface LedgerEntryDialogProps {
  isOpen: boolean
  onOpenChange: (open: boolean) => void
  defaultType?: LedgerType
  onSuccess: (entry: LedgerEntry) => void
}

interface LedgerForm {
  type: LedgerType
  date: string
  amount: number
  category: string
  paymentMethod: string
  description: string
  counterparty: string
  reference: string
  proofImage: string | null
}

type FieldErrors = Partial<Record<keyof LedgerEntryCreateRequest, string>>

const emptyForm = (type: LedgerType): LedgerForm => {
  const today = getLocalTodayIso()
  return {
    type,
    date: today,
    amount: 0,
    category: defaultLedgerCategory(type),
    paymentMethod: "Espèces",
    description: "",
    counterparty: "",
    reference: generateLedgerReference(type, today),
    proofImage: null,
  }
}

function validate(form: LedgerForm): FieldErrors {
  const parsed = ledgerEntryCreateSchema.safeParse(form)
  if (parsed.success) return {}
  const errors: FieldErrors = {}
  for (const issue of parsed.error.issues) {
    const field = issue.path[0] as keyof LedgerEntryCreateRequest
    if (!errors[field]) errors[field] = issue.message
  }
  return errors
}

export function LedgerEntryDialog({ isOpen, onOpenChange, defaultType = "IN", onSuccess }: LedgerEntryDialogProps) {
  const [form, setForm] = React.useState<LedgerForm>(() => emptyForm(defaultType))
  const [referenceIsAuto, setReferenceIsAuto] = React.useState(true)
  const [attempted, setAttempted] = React.useState(false)
  const [proofError, setProofError] = React.useState<string | null>(null)
  const [isReadingProof, setIsReadingProof] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const lockRef = React.useRef(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  /** Une image encore en lecture quand la fenêtre se ferme ne doit pas arriver dans l'écriture suivante. */
  const openIdRef = React.useRef(0)

  React.useEffect(() => {
    openIdRef.current += 1
    if (!isOpen) return
    setForm(emptyForm(defaultType))
    setReferenceIsAuto(true)
    setAttempted(false)
    setProofError(null)
    setIsReadingProof(false)
  }, [isOpen, defaultType])

  const update = (patch: Partial<LedgerForm>) => setForm((prev) => ({ ...prev, ...patch }))
  const isIncome = form.type === "IN"
  const errors = attempted ? validate(form) : {}

  const changeType = (type: LedgerType) => {
    if (type === form.type) return
    const known = type === "IN" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES
    update({
      type,
      // Les catégories d'une recette n'ont pas de sens pour une dépense ; une catégorie personnelle est gardée.
      category: !form.category || known.includes(form.category) ? defaultLedgerCategory(type) : form.category,
      ...(referenceIsAuto ? { reference: generateLedgerReference(type, form.date) } : {}),
    })
  }

  const changeDate = (date: string) =>
    update({ date, ...(referenceIsAuto && date ? { reference: generateLedgerReference(form.type, date) } : {}) })

  const handleProofChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // Vidé tout de suite : sans cela, choisir de nouveau le même fichier après l'avoir retiré ne faisait rien.
    event.target.value = ""
    if (!file) return
    const openId = openIdRef.current
    setIsReadingProof(true)
    setProofError(null)
    const result = await readProofImage(file)
    if (openId !== openIdRef.current) return
    setIsReadingProof(false)
    if (result.ok) update({ proofImage: result.dataUrl })
    else setProofError(result.error)
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (lockRef.current || isReadingProof) return
    if (Object.keys(validate(form)).length > 0) {
      setAttempted(true)
      focusFirstInvalid(event.currentTarget)
      return
    }
    const failure = "L'écriture n'a pas pu être enregistrée."
    lockRef.current = true
    setIsSubmitting(true)
    try {
      const res = await createLedgerEntryAction({
        ...form,
        category: form.category.trim(),
        description: form.description.trim(),
        counterparty: form.counterparty.trim(),
        reference: form.reference.trim(),
      })
      if (!res.success || !res.data) {
        toast.error(describeActionError(res, failure))
        return
      }
      onSuccess(res.data)
      onOpenChange(false)
    } catch {
      toast.error(failure)
    } finally {
      lockRef.current = false
      setIsSubmitting(false)
    }
  }

  return (
    <FormDialog
      open={isOpen}
      onOpenChange={onOpenChange}
      media={<IconBubble icon={isIncome ? ArrowDownLeft : ArrowUpRight} tone={isIncome ? "turquoise" : "ambre"} className="size-12 [&_svg]:size-[22px]" />}
      title={isIncome ? "Nouvelle recette" : "Nouvelle dépense"}
      description={isIncome ? "Argent reçu en dehors d'une facture : les règlements de factures s'inscrivent tout seuls." : "Argent sorti de la caisse, du téléphone ou de la banque."}
      onSubmit={handleSubmit}
      isPending={isSubmitting}
      submitDisabled={isReadingProof}
      submitLabel={isIncome ? "Enregistrer la recette" : "Enregistrer la dépense"}
    >
      <SegmentedControl
        label="Nature de l'écriture"
        options={[
          { value: "IN", label: "Recette" },
          { value: "OUT", label: "Dépense" },
        ]}
        value={form.type}
        onChange={(type) => !isSubmitting && changeType(type)}
        className="[&>button]:flex-1"
      />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <FieldRow id="ledger-amount" label="Montant (FCFA)" required error={errors.amount}>
          {(aria) => (
            <NumberField
              {...aria}
              value={form.amount}
              onValueChange={(amount) => update({ amount })}
              emptyWhenZero
              placeholder="0"
              disabled={isSubmitting}
              className="text-lg font-bold tabular-nums"
            />
          )}
        </FieldRow>
        <FieldRow id="ledger-date" label="Date" required error={errors.date}>
          {(aria) => (
            <DatePicker
              {...aria}
              label="Date de l'écriture"
              value={form.date}
              onChange={changeDate}
              max={getLocalTodayIso()}
              placeholder="JJ/MM/AAAA"
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
        <FieldRow id="ledger-category" label="Catégorie" required error={errors.category}>
          {(aria) => (
            <EditableSelect
              {...aria}
              groupKey={isIncome ? "ledger_income_category" : "ledger_expense_category"}
              value={form.category}
              onChange={(category) => update({ category })}
              defaultOptions={isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
              placeholder="Choisir une catégorie"
              addPlaceholder="Nouvelle catégorie"
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
        <FieldRow id="ledger-method" label="Mode de règlement" required error={errors.paymentMethod}>
          {(aria) => (
            <EditableSelect
              {...aria}
              groupKey="payment_method"
              value={form.paymentMethod}
              onChange={(paymentMethod) => update({ paymentMethod })}
              defaultOptions={[...DEFAULT_PAYMENT_METHODS]}
              placeholder="Choisir un mode de règlement"
              addPlaceholder="Nouveau mode de règlement"
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
      </div>

      <FieldRow id="ledger-description" label="Libellé" required error={errors.description}>
        {(aria) => (
          <Textarea
            {...aria}
            value={form.description}
            onChange={(e) => update({ description: e.target.value })}
            maxLength={1000}
            placeholder={isIncome ? "Vente au comptoir de deux extincteurs" : "Carburant pour l'intervention à Owendo"}
            disabled={isSubmitting}
            className="min-h-[72px]"
          />
        )}
      </FieldRow>

      <div className="grid grid-cols-1 items-start gap-4 sm:grid-cols-2">
        <FieldRow id="ledger-counterparty" label={isIncome ? "Payé par" : "Dépense faite par"} optional>
          {(aria) => (
            <Input
              {...aria}
              value={form.counterparty}
              onChange={(e) => update({ counterparty: e.target.value })}
              maxLength={255}
              placeholder={isIncome ? "Client ou payeur" : "Personne ou fournisseur"}
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
        <FieldRow id="ledger-reference" label="Référence" optional error={errors.reference} hint="Remplie toute seule&nbsp;; mettez le numéro de la pièce si vous l'avez.">
          {(aria) => (
            <div className="flex items-center gap-2">
              <Input
                {...aria}
                value={form.reference}
                onChange={(e) => {
                  update({ reference: e.target.value })
                  setReferenceIsAuto(false)
                }}
                maxLength={100}
                placeholder="N° de reçu ou de facture"
                disabled={isSubmitting}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                title="Générer une nouvelle référence"
                disabled={isSubmitting}
                onClick={() => {
                  update({ reference: generateLedgerReference(form.type, form.date) })
                  setReferenceIsAuto(true)
                }}
              >
                <RefreshCw />
                <span className="sr-only">Générer une nouvelle référence</span>
              </Button>
            </div>
          )}
        </FieldRow>
      </div>

      <FieldRow id="ledger-proof" label="Justificatif" optional error={proofError} hint={PROOF_HINT}>
        {(aria) => (
          <>
            <input ref={fileInputRef} type="file" accept={PROOF_ACCEPT} className="hidden" tabIndex={-1} onChange={handleProofChange} />
            {form.proofImage ? (
              <div className="flex items-center gap-3 rounded-xl bg-surface-sunken p-2.5">
                <img src={form.proofImage} alt="Aperçu du justificatif" className="size-14 shrink-0 rounded-lg object-cover" />
                <Button {...aria} type="button" variant="outline" size="sm" disabled={isSubmitting || isReadingProof} onClick={() => fileInputRef.current?.click()}>
                  Remplacer l&apos;image
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  title="Retirer le justificatif"
                  disabled={isSubmitting}
                  onClick={() => update({ proofImage: null })}
                  className="ml-auto text-muted-foreground hover:text-destructive"
                >
                  <Trash2 />
                  <span className="sr-only">Retirer le justificatif</span>
                </Button>
              </div>
            ) : (
              <button
                {...aria}
                type="button"
                disabled={isSubmitting || isReadingProof}
                onClick={() => fileInputRef.current?.click()}
                className="flex min-h-14 w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl border-[1.5px] border-dashed border-input px-4 text-sm font-medium text-muted-foreground transition-colors hover:border-primary hover:bg-surface-hover hover:text-foreground focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-60"
              >
                {isReadingProof ? <Loader2 className="size-5 animate-spin motion-reduce:animate-none" /> : <ImagePlus className="size-5 text-primary" />}
                {isReadingProof ? "Préparation de l'image…" : "Joindre la photo d'un reçu ou d'une facture"}
              </button>
            )}
          </>
        )}
      </FieldRow>
    </FormDialog>
  )
}
