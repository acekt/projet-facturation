"use client"

import * as React from "react"
import { ImagePlus, Loader2, RefreshCw, Trash2 } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Input } from "@workspace/ui/components/input"
import { DatePicker } from "@workspace/ui/components/date-picker"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { Textarea } from "@workspace/ui/components/textarea"
import { EditableSelect } from "@/components/features/common/EditableSelect"
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow"
import { NumberField } from "@/components/features/common/NumberField"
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
  const formRef = React.useRef<HTMLFormElement>(null)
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

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (lockRef.current || isReadingProof) return
    if (Object.keys(validate(form)).length > 0) {
      setAttempted(true)
      focusFirstInvalid(formRef.current)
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
    <Dialog open={isOpen} onOpenChange={(open) => { if (open || !lockRef.current) onOpenChange(open) }}>
      <DialogContent className="bg-card border-border sm:max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="text-foreground">{isIncome ? "Nouvelle recette" : "Nouvelle dépense"}</DialogTitle>
          <DialogDescription>
            {isIncome
              ? "Argent reçu en dehors d'une facture. Les règlements de factures s'inscrivent tout seuls."
              : "Argent sorti de la caisse ou de la banque."}
          </DialogDescription>
        </DialogHeader>

        <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col flex-1 min-h-0">
          <div className="-mx-6 px-6 pb-4 flex-1 min-h-0 overflow-y-auto space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldRow id="ledger-type" label="Nature">
              {(aria) => (
                <Select value={form.type} onValueChange={(value) => changeType(value as LedgerType)} disabled={isSubmitting}>
                  <SelectTrigger {...aria} className="w-full h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    <SelectItem value="IN">Recette (entrée d&apos;argent)</SelectItem>
                    <SelectItem value="OUT">Dépense (sortie d&apos;argent)</SelectItem>
                  </SelectContent>
                </Select>
              )}
            </FieldRow>
            <FieldRow
              id="ledger-date"
              label="Date"
              required
              error={errors.date}
            >
              {(aria) => (
                <DatePicker
                  {...aria}
                  label="Date de l'écriture"
                  value={form.date}
                  onChange={changeDate}
                  max={getLocalTodayIso()}
                  placeholder="JJ/MM/AAAA"
                  disabled={isSubmitting}
                  className="h-10 bg-background"
                />
              )}
            </FieldRow>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FieldRow id="ledger-amount" label="Montant (FCFA)" required error={errors.amount}>
              {(aria) => (
                <NumberField
                  {...aria}
                  value={form.amount}
                  onValueChange={(amount) => update({ amount })}
                  emptyWhenZero
                  placeholder="Montant de l'opération"
                  disabled={isSubmitting}
                  className="h-10 font-semibold tabular-nums"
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
                  placeholder="Sélectionner un mode de règlement"
                  addPlaceholder="Nouveau mode de règlement..."
                  disabled={isSubmitting}
                />
              )}
            </FieldRow>
          </div>

          <FieldRow id="ledger-category" label="Catégorie" required error={errors.category}>
            {(aria) => (
              <EditableSelect
                {...aria}
                groupKey={isIncome ? "ledger_income_category" : "ledger_expense_category"}
                value={form.category}
                onChange={(category) => update({ category })}
                defaultOptions={isIncome ? INCOME_CATEGORIES : EXPENSE_CATEGORIES}
                placeholder="Sélectionner une catégorie"
                addPlaceholder="Nouvelle catégorie..."
                disabled={isSubmitting}
              />
            )}
          </FieldRow>

          <FieldRow id="ledger-description" label="Libellé" required error={errors.description}>
            {(aria) => (
              <Textarea
                {...aria}
                value={form.description}
                onChange={(e) => update({ description: e.target.value })}
                maxLength={1000}
                placeholder={isIncome ? "Ex. : vente au comptoir de deux extincteurs" : "Ex. : carburant pour l'intervention à Owendo"}
                disabled={isSubmitting}
              />
            )}
          </FieldRow>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
            <FieldRow id="ledger-counterparty" label={isIncome ? "Payé par" : "Dépense faite par"} optional>
              {(aria) => (
                <Input
                  {...aria}
                  value={form.counterparty}
                  onChange={(e) => update({ counterparty: e.target.value })}
                  maxLength={255}
                  placeholder={isIncome ? "Client ou payeur" : "Personne ou fournisseur"}
                  disabled={isSubmitting}
                  className="h-10"
                />
              )}
            </FieldRow>
            <FieldRow id="ledger-reference" label="Référence" optional error={errors.reference} hint="Générée automatiquement ; remplacez-la par le numéro de la pièce si vous l'avez.">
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
                    className="h-10 font-mono text-sm"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    aria-label="Générer une nouvelle référence"
                    title="Générer une nouvelle référence"
                    disabled={isSubmitting}
                    onClick={() => {
                      update({ reference: generateLedgerReference(form.type, form.date) })
                      setReferenceIsAuto(true)
                    }}
                    className="h-10 w-10 shrink-0"
                  >
                    <RefreshCw className="w-4 h-4 text-muted-foreground" />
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
                  <div className="flex items-center gap-3 p-2.5 rounded-lg border border-border bg-secondary/30">
                    <img src={form.proofImage} alt="Aperçu du justificatif" className="h-12 w-12 rounded object-cover border border-border shrink-0" />
                    <Button
                      {...aria}
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={isSubmitting || isReadingProof}
                      onClick={() => fileInputRef.current?.click()}
                      className="cursor-pointer"
                    >
                      Remplacer l&apos;image
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Retirer le justificatif"
                      title="Retirer le justificatif"
                      disabled={isSubmitting}
                      onClick={() => update({ proofImage: null })}
                      className="ml-auto text-muted-foreground hover:text-destructive cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    {...aria}
                    type="button"
                    variant="outline"
                    disabled={isSubmitting || isReadingProof}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-11 border-dashed gap-2 font-normal text-muted-foreground cursor-pointer"
                  >
                    {isReadingProof ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4 text-primary" />}
                    {isReadingProof ? "Préparation de l'image…" : "Joindre la photo d'un reçu ou d'une facture"}
                  </Button>
                )}
              </>
            )}
          </FieldRow>

          </div>

          <DialogFooter className="pt-4 border-t border-border">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting} className="cursor-pointer">
              Annuler
            </Button>
            <Button type="submit" disabled={isSubmitting || isReadingProof} className="cursor-pointer">
              {isSubmitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {isSubmitting ? "Enregistrement…" : isIncome ? "Enregistrer la recette" : "Enregistrer la dépense"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
