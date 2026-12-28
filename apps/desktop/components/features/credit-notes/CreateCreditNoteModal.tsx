"use client"

import * as React from "react"
import { RefreshCcw } from "lucide-react"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@workspace/ui/components/dialog"
import { Button } from "@workspace/ui/components/button"
import { createCreditNote, getCreditNotes } from "@/app/actions/credit-note.actions"
import { getInvoices } from "@/app/actions/invoice.actions"
import { computeTotals } from "@/lib/math-logic"
import { useStore, type Invoice, type CreditNote } from "@/lib/store"
import { formatCurrency } from "@/lib/utils"
import { toUserMessage } from "@/lib/utils/action-error"
import { withOverpaymentChoice, type OverpaymentChoice } from "@/lib/utils/credit-note-status"
import { displayDocumentNumber } from "@/lib/utils/document-number"
import { getInvoicePaymentSummary, isActiveCreditNote } from "@/lib/utils/invoice-payment"
import { computeCreditNoteTotals, creditNoteRates, htForTotal } from "@/lib/utils/tax-rate"
import { toast } from "sonner"
import { DocumentSuccessModal } from "@/components/features/common/DocumentSuccessModal"
import { CreditNoteFormBody, type CreditLineDraft } from "./CreditNoteFormBody"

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
  return paid > 0
    ? `Avoir rectificatif sur la facture ${invoice.number}`
    : `Avoir déduit de la facture ${invoice.number}`
}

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
  const [applyCss, setApplyCss] = React.useState<boolean>(true)
  const [applyTps, setApplyTps] = React.useState<boolean>(false)
  const [applyTva, setApplyTva] = React.useState<boolean>(true)
  const [restock, setRestock] = React.useState(true)
  const [showLineErrors, setShowLineErrors] = React.useState(false)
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
    () => (activeInvoice ? creditNoteRates(activeInvoice, settings, { applyCss: true, applyTps: true, applyTva: true }) : null),
    [activeInvoice, settings]
  )
  const activeRates = React.useMemo(
    () => ({
      cssRate: applyCss ? invoiceRates?.cssRate ?? 0 : 0,
      tpsRate: applyTps ? invoiceRates?.tpsRate ?? 0 : 0,
      tvaRate: applyTva ? invoiceRates?.tvaRate ?? 0 : 0,
    }),
    [applyCss, applyTps, applyTva, invoiceRates]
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

      const invApplyTva = invoice.tvaAmount > 0
      const invApplyTps = Boolean(invoice.tpsAmount && invoice.tpsAmount > 0)
      const invApplyCss = Boolean(invoice.cssAmount && invoice.cssAmount > 0)
      setApplyTva(invApplyTva)
      setApplyTps(invApplyTps)
      setApplyCss(invApplyCss)

      const rates = creditNoteRates(invoice, settings, { applyCss: invApplyCss, applyTps: invApplyTps, applyTva: invApplyTva })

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
              description: `Solde de la facture ${invoice.number}`,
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
            description: `Avoir sur facture ${invoice.number}`,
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
    setShowLineErrors(false)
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
    setShowLineErrors(false)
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
        description: `Solde de la facture ${activeInvoice.number}`,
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

  // Ligne vide : ignorée. Ligne commencée mais incomplète : signalée. Avant, elle comptait dans le total affiché
  // puis disparaissait à l'enregistrement, et l'avoir émis n'avait pas le montant annoncé.
  const invalidLineIds = React.useMemo(() => {
    const ids = new Set<string>()
    for (const l of lines) {
      const isBlank = !l.description.trim() && !(l.unitPrice > 0)
      if (!isBlank && !(l.description.trim() && l.quantity > 0 && l.unitPrice > 0)) ids.add(l.id)
    }
    return ids
  }, [lines])

  const hasTrackedArticle = lines.some((l) => l.serviceId && services.some((s) => s.id === l.serviceId && Number(s.trackStock) === 1))

  const handleSubmit = async () => {
    if (isSubmitting || submitLockRef.current) return
    if (!activeInvoice) {
      toast.error("Choisissez la facture concernée.")
      return
    }

    if (!reason.trim()) {
      toast.error("Indiquez le motif de l'avoir.")
      return
    }

    if (invalidLineIds.size > 0) {
      setShowLineErrors(true)
      toast.error("Complétez les lignes signalées : désignation, quantité et prix unitaire.")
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
        toast.error(`« ${it.description} » figure deux fois. Regroupez la quantité sur une seule ligne.`);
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
        applyCss,
        applyTps,
        applyTva,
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
      <Dialog
        open={open && !createdSummary}
        onOpenChange={(v) => {
          if (!v && !submitLockRef.current) handleClose()
        }}
      >
        <DialogContent className="bg-card border-border sm:max-w-[720px] max-h-[90vh] flex flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="p-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="flex items-center gap-2 text-foreground">
              <RefreshCcw className="w-5 h-5 text-primary" />
              Nouvel avoir
            </DialogTitle>
            <DialogDescription>
              Un avoir annule ou rectifie une facture déjà émise. Une fois émis, il ne peut plus être modifié.
            </DialogDescription>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto overflow-x-hidden px-6 py-4 space-y-4">
            <CreditNoteFormBody
              initialInvoice={initialInvoice}
              activeInvoice={activeInvoice}
              eligibleInvoices={eligibleInvoices}
              selectedInvoiceId={selectedInvoiceId}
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
              onRestoreOriginalLines={handleRestoreOriginalLines}
              computedTotals={computedTotals}
              settings={invoiceRates ?? settings}
              applyCss={applyCss}
              onApplyCssChange={setApplyCss}
              applyTps={applyTps}
              onApplyTpsChange={setApplyTps}
              applyTva={applyTva}
              onApplyTvaChange={setApplyTva}
              isExceedingCeiling={isExceedingCeiling}
              restock={restock}
              onRestockChange={hasTrackedArticle ? setRestock : undefined}
              invalidLineIds={showLineErrors ? invalidLineIds : undefined}
            />
          </div>

          <div className="p-6 pt-3 shrink-0 border-t border-border bg-muted/20 flex justify-end gap-2">
            <Button variant="outline" onClick={handleClose} disabled={isSubmitting}>
              Annuler
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={!activeInvoice || !reason.trim() || computedTotals.total <= 0 || isExceedingCeiling || isSubmitting}
            >
              {isSubmitting ? "Émission…" : "Émettre l'avoir"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <DocumentSuccessModal
        isOpen={Boolean(createdSummary)}
        onOpenChange={(isOpenState) => {
          if (!isOpenState) handleClose()
        }}
        title="Avoir émis"
        subtitle={`L'avoir ${createdSummary?.noteNumber || ""} est enregistré et le reste à payer de la facture est à jour.`}
        details={[
          {
            label: "Numéro de l'avoir",
            value: <span className="font-mono font-bold text-foreground">{createdSummary?.noteNumber}</span>,
          },
          { label: "Client", value: createdSummary?.clientName || "—" },
          {
            label: "Facture d'origine",
            value: <span className="font-mono font-semibold text-foreground">{displayDocumentNumber(createdSummary?.invoiceNumber)}</span>,
          },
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
