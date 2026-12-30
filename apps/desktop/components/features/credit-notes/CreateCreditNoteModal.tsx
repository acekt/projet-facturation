"use client"

import * as React from "react"
import { Undo2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import { IconTile } from "@workspace/ui/components/icon-tile"
import { createCreditNote, getCreditNotes } from "@/app/actions/credit-note.actions"
import { getInvoices } from "@/app/actions/invoice.actions"
import { computeTotals } from "@/lib/math-logic"
import { useStore, type Invoice, type CreditNote } from "@/lib/store"
import { cn, formatCurrency } from "@/lib/utils"
import { toUserMessage } from "@/lib/utils/action-error"
import { withOverpaymentChoice, type OverpaymentChoice } from "@/lib/utils/credit-note-status"
import type { TaxFlags } from "@/lib/utils/document-draft"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { getInvoicePaymentSummary, isActiveCreditNote } from "@/lib/utils/invoice-payment"
import { computeCreditNoteTotals, creditNoteRates, htForTotal } from "@/lib/utils/tax-rate"
import { toast } from "sonner"
import { DocumentSuccessModal } from "@/components/features/common/DocumentSuccessModal"
import { focusFirstInvalid } from "@/components/features/common/FieldRow"
import { FormDialog } from "@/components/features/common/FormDialog"
import { CreditNoteFormBody, creditLineProblem, type CreditLineDraft } from "./CreditNoteFormBody"

/** Lignes de la facture reprises telles quelles dans l'avoir. */
function linesFromInvoice(invoice: Invoice): CreditLineDraft[] {
  return (invoice.items || []).map((it, idx) => ({
    id: String(idx + 1),
    description: it.description,
    quantity: it.quantity,
    unitPrice: Math.round(it.unitPrice),
    serviceId: (it as { serviceId?: string | null }).serviceId || null,
  }))
}

/** Motif proposé ; il n'est remplacé au changement de facture que si la personne ne l'a pas modifié. */
function suggestedReason(invoice: Invoice, creditNotes: CreditNote[]): string {
  const { paid } = getInvoicePaymentSummary(invoice, creditNotes)
  // Le motif est imprimé sur l'avoir : le numéro y figure comme sur la facture, sans suffixe technique.
  const number = displayDocumentNumber(invoice.number)
  return paid > 0 ? `Avoir rectificatif sur la facture ${number}` : `Avoir déduit de la facture ${number}`
}

const balanceLabel = (invoice: Invoice) => `Solde de la facture ${displayDocumentNumber(invoice.number)}`

interface CreateCreditNoteModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialInvoice?: Invoice | null
  invoices: Invoice[]
  creditNotes: CreditNote[]
  onSuccess?: () => void
  onPreview?: (creditNote: CreditNote) => void
}

export function CreateCreditNoteModal({
  open,
  onOpenChange,
  initialInvoice,
  invoices,
  creditNotes,
  onSuccess,
  onPreview,
}: CreateCreditNoteModalProps) {
  const setInvoices = useStore((state) => state.setInvoices)
  const setCreditNotes = useStore((state) => state.setCreditNotes)
  const settings = useStore((state) => state.settings)
  const services = useStore((state) => state.services)

  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState<string>("")
  const [reason, setReason] = React.useState<string>("")
  // Gardé à part du motif : choisir un motif dans la liste effaçait « À garder en crédit ».
  const [overpaymentChoice, setOverpaymentChoice] = React.useState<OverpaymentChoice>("refund")
  const [lines, setLines] = React.useState<CreditLineDraft[]>([])
  const [isSubmitting, setIsSubmitting] = React.useState(false)
  const submitLockRef = React.useRef(false)
  const [taxes, setTaxes] = React.useState<TaxFlags>({ css: true, tps: false, tva: true })
  const [restock, setRestock] = React.useState(true)
  const [showErrors, setShowErrors] = React.useState(false)
  const nextLineIdRef = React.useRef(1000)
  const [createdSummary, setCreatedSummary] = React.useState<{
    noteNumber: string
    clientName: string
    invoiceNumber: string
    amount: number
    newBalance: number
    createdNote?: CreditNote
  } | null>(null)

  const eligibleInvoices = React.useMemo(() => {
    return invoices.filter((inv) => {
      // Mission 09, lot 1 : statut comparé sans tenir compte de la casse ('CANCELLED' et 'cancelled' coexistent).
      const invStatus = String(inv.status || "").toUpperCase()
      if (["CANCELLED", "ANNULEE", "DRAFT", "BROUILLON"].includes(invStatus)) return false
      const credited = creditNotes
        .filter((cn) => cn.invoiceId === inv.id && isActiveCreditNote(cn))
        .reduce((sum, cn) => sum + Math.round(cn.total || 0), 0)
      return Math.round(inv.total) - credited > 0
    })
  }, [invoices, creditNotes])

  const activeInvoice = React.useMemo(() => {
    if (initialInvoice) return initialInvoice
    return eligibleInvoices.find((inv) => inv.id === selectedInvoiceId) || null
  }, [initialInvoice, eligibleInvoices, selectedInvoiceId])

  // Même calcul que la liste des factures : avoirs antérieurs déduits. Le formulaire les oubliait, et annonçait un
  // « solde restant » et un trop-perçu faux dès le deuxième avoir.
  const payment = React.useMemo(
    () => (activeInvoice ? getInvoicePaymentSummary(activeInvoice, creditNotes) : null),
    [activeInvoice, creditNotes]
  )
  const maxRefundableTtc = activeInvoice && payment ? Math.max(0, Math.round(activeInvoice.total) - Math.round(payment.credited)) : 0

  // Taux de la facture d'origine, comme le serveur : l'avoir annule la taxe facturée, pas celle d'aujourd'hui.
  const invoiceRates = React.useMemo(
    () =>
      activeInvoice
        ? creditNoteRates(activeInvoice, settings, { applyCss: true, applyTps: true, applyTva: true })
        : { cssRate: 0, tpsRate: 0, tvaRate: 0 },
    [activeInvoice, settings]
  )
  const activeRates = React.useMemo(
    () => ({
      cssRate: taxes.css ? invoiceRates.cssRate : 0,
      tpsRate: taxes.tps ? invoiceRates.tpsRate : 0,
      tvaRate: taxes.tva ? invoiceRates.tvaRate : 0,
    }),
    [taxes, invoiceRates]
  )

  const getHTForTargetTTC = React.useCallback(
    (invoice: Invoice, targetTTC: number, rates: { tvaRate: number; tpsRate: number; cssRate: number }) =>
      htForTotal(targetTTC, (unitPrice) => computeCreditNoteTotals(invoice, [{ quantity: 1, unitPrice }], rates).total),
    []
  )

  const initLinesFromInvoice = React.useCallback(
    (invoice: Invoice) => {
      const credited = creditNotes
        .filter((cn) => cn.invoiceId === invoice.id && isActiveCreditNote(cn))
        .reduce((sum, cn) => sum + Math.round(cn.total || 0), 0)
      const availableCeiling = Math.max(0, Math.round(invoice.total) - credited)

      const invoiced: TaxFlags = { css: Number(invoice.cssAmount) > 0, tps: Number(invoice.tpsAmount) > 0, tva: Number(invoice.tvaAmount) > 0 }
      setTaxes(invoiced)

      const rates = creditNoteRates(invoice, settings, { applyCss: invoiced.css, applyTps: invoiced.tps, applyTva: invoiced.tva })

      if (invoice.items && invoice.items.length > 0) {
        const rawLines = linesFromInvoice(invoice)

        const initialTotals = computeCreditNoteTotals(
          invoice,
          rawLines.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice })),
          rates
        )

        if (initialTotals.total > availableCeiling && availableCeiling > 0) {
          const candidateHT = getHTForTargetTTC(invoice, availableCeiling, rates)
          setLines([
            {
              id: "1",
              description: balanceLabel(invoice),
              quantity: 1,
              unitPrice: candidateHT,
              serviceId: null,
            },
          ])
        } else {
          setLines(rawLines)
        }
      } else {
        const candidateHT = getHTForTargetTTC(invoice, availableCeiling, rates)
        setLines([
          {
            id: "1",
            description: `Avoir sur facture ${displayDocumentNumber(invoice.number)}`,
            quantity: 1,
            unitPrice: candidateHT > 0 ? candidateHT : Math.round(invoice.subtotal || invoice.total),
            serviceId: null,
          },
        ])
      }
    },
    [creditNotes, settings, getHTForTargetTTC]
  )

  // Initialisation à l'ouverture seulement. Elle dépendait aussi des avoirs et des paramètres : une synchronisation
  // pendant la saisie remettait le formulaire à zéro et effaçait ce qui venait d'être tapé.
  const wasOpenRef = React.useRef(false)
  React.useEffect(() => {
    if (!open) {
      wasOpenRef.current = false
      return
    }
    if (wasOpenRef.current) return
    wasOpenRef.current = true
    setCreatedSummary(null)
    setShowErrors(false)
    setRestock(true)
    setOverpaymentChoice("refund")
    if (initialInvoice) {
      setSelectedInvoiceId(initialInvoice.id)
      setReason(suggestedReason(initialInvoice, creditNotes))
      initLinesFromInvoice(initialInvoice)
    } else {
      setSelectedInvoiceId("")
      setReason("")
      setLines([])
    }
  }, [open, initialInvoice, initLinesFromInvoice, creditNotes])

  const handleInvoiceSelect = (invId: string) => {
    const target = eligibleInvoices.find((inv) => inv.id === invId)
    const isUntouched = !reason.trim() || (activeInvoice !== null && reason === suggestedReason(activeInvoice, creditNotes))
    setSelectedInvoiceId(invId)
    setShowErrors(false)
    if (target) {
      if (isUntouched) setReason(suggestedReason(target, creditNotes))
      initLinesFromInvoice(target)
    }
  }

  const handleAdjustToRemainingCeiling = () => {
    if (!activeInvoice || maxRefundableTtc <= 0) return
    const candidateHT = getHTForTargetTTC(activeInvoice, maxRefundableTtc, activeRates)
    setLines([
      {
        id: String(nextLineIdRef.current++),
        description: balanceLabel(activeInvoice),
        quantity: 1,
        unitPrice: candidateHT,
        serviceId: null,
      },
    ])
  }

  const handleRestoreOriginalLines = () => {
    if (!activeInvoice) return
    if (activeInvoice.items && activeInvoice.items.length > 0) setLines(linesFromInvoice(activeInvoice))
  }

  const addLine = () => {
    setLines((prev) => [
      ...prev,
      { id: String(nextLineIdRef.current++), description: "", quantity: 1, unitPrice: 0 },
    ])
  }

  const updateLine = (index: number, patch: Partial<CreditLineDraft>) => {
    setLines((prev) => {
      const copy = [...prev]
      copy[index] = { ...copy[index], ...patch }
      return copy
    })
  }

  const removeLine = (index: number) => {
    setLines((prev) => prev.filter((_, idx) => idx !== index))
  }

  const computedTotals = React.useMemo(() => {
    const items = lines.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPrice }))
    return activeInvoice ? computeCreditNoteTotals(activeInvoice, items, activeRates) : computeTotals(items, 0, activeRates)
  }, [lines, activeRates, activeInvoice])

  const isExceedingCeiling = computedTotals.total > maxRefundableTtc

  const hasTrackedArticle = lines.some((l) => l.serviceId && services.some((s) => s.id === l.serviceId && Number(s.trackStock) === 1))

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (isSubmitting || submitLockRef.current) return
    if (!activeInvoice) {
      toast.error("Choisissez la facture concernée.")
      return
    }

    // Ligne vide : ignorée. Ligne commencée mais incomplète : signalée. Avant, elle comptait dans le total affiché
    // puis disparaissait à l'enregistrement, et l'avoir émis n'avait pas le montant annoncé.
    if (!reason.trim() || lines.some((line) => creditLineProblem(line))) {
      setShowErrors(true)
      focusFirstInvalid(event.currentTarget)
      return
    }

    const validItems = lines
      .filter((l) => l.description.trim() && l.quantity > 0 && l.unitPrice > 0)
      .map((l) => ({
        description: l.description.trim(),
        quantity: l.quantity,
        unitPrice: Math.round(l.unitPrice),
        serviceId: l.serviceId || null,
      }))

    if (validItems.length === 0) {
      toast.error("Ajoutez au moins une ligne avec un montant.")
      return
    }

    const seenSvc = new Set<string>();
    for (let i = 0; i < validItems.length; i++) {
      const it = validItems[i];
      const key = it.serviceId ? String(it.serviceId).trim() : it.description.trim().toLowerCase();
      if (seenSvc.has(key)) {
        toast.error(`«\u00a0${it.description}\u00a0» figure deux fois. Regroupez la quantité sur une seule ligne.`);
        return;
      }
      seenSvc.add(key);
    }

    if (computedTotals.total <= 0) {
      toast.error("Le montant total de l'avoir doit être supérieur à zéro")
      return
    }

    if (isExceedingCeiling) {
      toast.error(`L'avoir (${formatCurrency(computedTotals.total)}) ne peut pas dépasser ${formatCurrency(maxRefundableTtc)}.`)
      return
    }

    submitLockRef.current = true
    setIsSubmitting(true)
    try {
      const res = await createCreditNote({
        invoiceId: activeInvoice.id,
        reason: withOverpaymentChoice(
          reason,
          computedTotals.total > (payment?.remaining ?? 0) ? overpaymentChoice : null
        ),
        items: validItems,
        applyCss: taxes.css,
        applyTps: taxes.tps,
        applyTva: taxes.tva,
        restock: hasTrackedArticle ? restock : undefined,
      })

      if (!res.success) {
        toast.error(toUserMessage(res.error, "L'avoir n'a pas pu être émis."))
        return
      }

      const [updatedNotes, updatedInvoices] = await Promise.all([
        getCreditNotes(),
        getInvoices(),
      ])
      if (updatedNotes.success && updatedNotes.data) setCreditNotes(updatedNotes.data)
      if (updatedInvoices.success && updatedInvoices.data) setInvoices(updatedInvoices.data)
      void useStore.getState().refreshStockData(true)
      useStore.getState().invalidateLedgerCache()

      const createdObj = res.data
      const fullCreatedNote = updatedNotes.success && updatedNotes.data
        ? updatedNotes.data.find((cn) => cn.id === createdObj?.id) || (createdObj as unknown as CreditNote)
        : (createdObj as unknown as CreditNote)
      setCreatedSummary({
        noteNumber: createdObj?.number || "",
        clientName: activeInvoice.clientName,
        invoiceNumber: activeInvoice.number,
        amount: fullCreatedNote?.total ?? computedTotals.total,
        // Paiements déduits : la fenêtre annonçait « Nouveau solde exigible » sans tenir compte de ce qui était payé.
        newBalance: Math.max(0, (payment?.remaining ?? 0) - (fullCreatedNote?.total ?? computedTotals.total)),
        createdNote: fullCreatedNote,
      })
      onSuccess?.()
    } catch {
      toast.error("L'avoir n'a pas pu être émis.")
    } finally {
      setIsSubmitting(false)
      submitLockRef.current = false
    }
  }

  const handleClose = () => {
    setCreatedSummary(null)
    onOpenChange(false)
  }

  return (
    <>
      <FormDialog
        open={open && !createdSummary}
        onOpenChange={(v) => {
          if (!v && !submitLockRef.current) handleClose()
        }}
        media={<IconTile icon={Undo2} tone="turquoise" className="size-12 rounded-2xl" />}
        title="Nouvel avoir"
        description="Un avoir annule ou rectifie une facture déjà émise. Une fois émis, il ne peut plus être modifié."
        onSubmit={handleSubmit}
        isPending={isSubmitting}
        submitLabel="Émettre l'avoir"
        pendingLabel="Émission…"
        submitDisabled={!activeInvoice || isExceedingCeiling}
        note={
          activeInvoice && (
            <>
              <p id="cn-total">Total TTC de l&apos;avoir</p>
              <output
                aria-labelledby="cn-total"
                className={cn("block text-2xl leading-[1.15] font-bold tracking-[-0.03em] whitespace-nowrap text-foreground tabular-nums", isExceedingCeiling && "text-corail-ink")}
              >
                {formatCurrency(computedTotals.total)}
              </output>
              {isExceedingCeiling && (
                <p role="alert" className="pt-1 font-medium text-corail-ink">
                  {`Au plus ${formatCurrency(maxRefundableTtc)}. `}
                  <Button type="button" variant="link" size="sm" onClick={handleAdjustToRemainingCeiling} className="h-auto px-0">
                    Ramener au maximum
                  </Button>
                </p>
              )}
            </>
          )
        }
        className="sm:max-w-[780px]"
      >
        {/* Entrée dans un champ n'émet pas l'avoir : l'action est définitive, elle passe par son bouton. */}
        <div
          className="space-y-5"
          onKeyDown={(event) => {
            if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault()
          }}
        >
          <CreditNoteFormBody
            isInvoiceFixed={Boolean(initialInvoice)}
            activeInvoice={activeInvoice}
            eligibleInvoices={eligibleInvoices}
            onInvoiceSelect={handleInvoiceSelect}
            maxRefundableTtc={maxRefundableTtc}
            paidAmount={payment?.paid ?? 0}
            remainingBeforeCredit={payment?.remaining ?? 0}
            overpaymentChoice={overpaymentChoice}
            onOverpaymentChoiceChange={setOverpaymentChoice}
            reason={reason}
            onReasonChange={setReason}
            lines={lines}
            onUpdateLine={updateLine}
            onAddLine={addLine}
            onRemoveLine={removeLine}
            onAdjustToRemaining={handleAdjustToRemainingCeiling}
            onRestoreOriginalLines={activeInvoice?.items?.length ? handleRestoreOriginalLines : undefined}
            computedTotals={computedTotals}
            rates={invoiceRates}
            taxes={taxes}
            onTaxesChange={setTaxes}
            restock={restock}
            onRestockChange={hasTrackedArticle ? setRestock : undefined}
            showErrors={showErrors}
            disabled={isSubmitting}
          />
        </div>
      </FormDialog>

      <DocumentSuccessModal
        isOpen={Boolean(createdSummary)}
        onOpenChange={(isOpenState) => {
          if (!isOpenState) handleClose()
        }}
        title="Avoir émis"
        subtitle={`L'avoir ${displayDocumentNumber(createdSummary?.noteNumber)} est enregistré et le reste à payer de la facture est à jour.`}
        details={[
          { label: "Client", value: createdSummary?.clientName || "—" },
          { label: "Facture d'origine", value: displayDocumentNumber(createdSummary?.invoiceNumber) },
          {
            label: "Total TTC de l'avoir",
            value: formatCurrency(createdSummary?.amount || 0),
            isAmount: true,
          },
          {
            label: "Reste à payer sur la facture",
            value: formatCurrency(createdSummary?.newBalance || 0),
            isAmount: true,
          },
        ]}
        onClose={handleClose}
        onPreview={
          onPreview && createdSummary?.createdNote
            ? () => {
                const note = createdSummary.createdNote!
                handleClose()
                onPreview(note)
              }
            : undefined
        }
        previewLabel="Aperçu de l'avoir"
      />
    </>
  )
}
