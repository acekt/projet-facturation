"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import { Input } from "@workspace/ui/components/input";
import { EditableSelect } from "@/components/features/common/EditableSelect";
import { FieldRow, focusFirstInvalid } from "@/components/features/common/FieldRow";
import { FormDialog } from "@/components/features/common/FormDialog";
import { NumberField } from "@/components/features/common/NumberField";
import { QuickChoices } from "@/components/features/common/QuickChoices";
import { DEFAULT_PAYMENT_METHODS } from "@/lib/constants/payment-methods";
import { formatCurrency, formatDate, formatNumberOnly, getLocalTodayIso, parseDateInputToIso } from "@/lib/utils";
import { documentTitle } from "@/lib/utils/document-number";
import { getInvoicePaymentSummary, type InvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import type { CreditNote, Invoice } from "@/lib/store";

export function generateAutoPaymentReference(dateStr?: string): string {
  const isoDate = parseDateInputToIso(dateStr) || getLocalTodayIso();
  const [year, month, day] = isoDate.split("-");
  const cleanDate =
    year && month && day ? `${day}${month}${year}` : getLocalTodayIso().split("-").reverse().join("");
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `REG-${cleanDate}-${rand}`;
}

export { DEFAULT_PAYMENT_METHODS };

export interface PaymentFormValues {
  amount: number;
  paymentMethod: string;
  date: string;
  reference: string;
}

interface PaymentDialogProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  creditNotes?: CreditNote[];
  /** Enregistre le règlement. Retourne `false` si le serveur l'a refusé : la fenêtre reste ouverte. */
  onSubmit: (values: PaymentFormValues) => Promise<boolean>;
}

export function getPaymentAmountError(amount: number, remaining: number): string | null {
  if (!(amount > 0)) return "Saisissez le montant reçu.";
  if (amount > remaining) return `Le montant dépasse le reste à payer (${formatCurrency(remaining)}).`;
  return null;
}

/** Montants courants : tout ce qui reste, ou un acompte sur le total, tant qu'il ne dépasse pas ce reste. */
export function quickPayments(total: number, remaining: number): { value: number; label: string }[] {
  const deposits = [50, 30]
    .map((percent) => ({ value: Math.round((total * percent) / 100), label: `${percent}\u00a0% du total` }))
    .filter((deposit) => deposit.value > 0 && deposit.value < remaining);
  return [{ value: remaining, label: "Solde complet" }, ...deposits];
}

/** Encaissement d'une facture. Le reste à payer est proposé ; un acompte se tape directement. */
export function PaymentDialog({ isOpen, onOpenChange, invoice, creditNotes = [], onSubmit }: PaymentDialogProps) {
  return isOpen && invoice ? (
    <PaymentForm key={invoice.id} invoice={invoice} summary={getInvoicePaymentSummary(invoice, creditNotes)} onOpenChange={onOpenChange} onSubmit={onSubmit} />
  ) : null;
}

function PaymentForm({ onOpenChange, onSubmit, ...opened }: Pick<PaymentDialogProps, "onOpenChange" | "onSubmit"> & { invoice: Invoice; summary: InvoicePaymentSummary }) {
  // Chiffres de l'ouverture : la facture se met à jour derrière la fenêtre juste avant qu'elle se ferme.
  const [{ invoice, summary }] = React.useState(opened);
  const { remaining } = summary;
  const [amount, setAmount] = React.useState(remaining);
  const [method, setMethod] = React.useState("Espèces");
  const [date, setDate] = React.useState(getLocalTodayIso);
  const [reference, setReference] = React.useState(() => generateAutoPaymentReference());
  const [referenceIsAuto, setReferenceIsAuto] = React.useState(true);
  const [showErrors, setShowErrors] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);

  const amountError = getPaymentAmountError(amount, remaining);
  // Un montant trop élevé se signale pendant la saisie ; un champ vide, seulement à l'enregistrement.
  const shownError = amount > 0 || showErrors ? amountError : null;
  const quick = quickPayments(invoice.total, remaining);

  const handleDateChange = (iso: string) => {
    setDate(iso);
    // La référence générée porte la date du paiement ; une référence saisie à la main n'est jamais remplacée.
    if (referenceIsAuto) setReference(generateAutoPaymentReference(iso));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitLockRef.current) return;
    if (amountError || !date) {
      setShowErrors(true);
      focusFirstInvalid(event.currentTarget);
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const ok = await onSubmit({ amount, paymentMethod: method || "Espèces", date, reference: reference.trim() });
      if (ok) onOpenChange(false);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <FormDialog
      open
      onOpenChange={onOpenChange}
      media={<InitialsAvatar name={invoice.clientName} className="size-12" />}
      title="Enregistrer un règlement"
      description={`${documentTitle("Facture", invoice.number)}, ${invoice.clientName}`}
      onSubmit={handleSubmit}
      isPending={isSubmitting}
      submitLabel="Enregistrer le règlement"
      submitDisabled={remaining <= 0}
      bodyClassName="space-y-5"
    >
      <PaymentProgress invoice={invoice} summary={summary} />

      <div className="space-y-2.5">
        <FieldRow
          id="payment-amount"
          label="Montant reçu en FCFA"
          required
          error={shownError}
          hint={shownError ? undefined : amount === remaining ? "La facture sera soldée." : `Il restera ${formatCurrency(remaining - amount)} à payer.`}
        >
          {(aria) => (
            <NumberField {...aria} value={amount} onValueChange={setAmount} emptyWhenZero disabled={isSubmitting} className="h-14 px-4 text-xl font-bold tracking-[-0.02em] tabular-nums" />
          )}
        </FieldRow>
        {quick.length > 1 && (
          <QuickChoices label="Montants courants" options={quick} value={quick.find((choice) => choice.value === amount)?.value ?? null} onChange={setAmount} disabled={isSubmitting} />
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FieldRow id="payment-date" label="Date du règlement" required error={showErrors && !date ? "Choisissez la date du règlement." : null}>
          {(aria) => <DatePicker {...aria} label="Date du règlement" value={date} onChange={handleDateChange} max={getLocalTodayIso()} placeholder="JJ/MM/AAAA" disabled={isSubmitting} />}
        </FieldRow>
        <FieldRow id="payment-method" label="Mode de règlement">
          {(aria) => (
            <EditableSelect
              {...aria}
              groupKey="payment_method"
              value={method}
              onChange={setMethod}
              defaultOptions={[...DEFAULT_PAYMENT_METHODS]}
              placeholder="Choisir un mode de règlement"
              addPlaceholder="Nouveau mode de règlement"
              disabled={isSubmitting}
            />
          )}
        </FieldRow>
      </div>

      <FieldRow id="payment-reference" label="Référence" hint="Proposée par l'application. Remplacez-la par le numéro du chèque ou de la transaction.">
        {(aria) => (
          <div className="flex items-center gap-2">
            <Input
              {...aria}
              autoComplete="off"
              placeholder="N° de chèque, de virement ou de transaction"
              value={reference}
              maxLength={100}
              onChange={(e) => {
                setReference(e.target.value);
                setReferenceIsAuto(false);
              }}
              disabled={isSubmitting}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              title="Générer une nouvelle référence"
              disabled={isSubmitting}
              onClick={() => {
                setReference(generateAutoPaymentReference(date));
                setReferenceIsAuto(true);
              }}
            >
              <RefreshCw />
              <span className="sr-only">Générer une nouvelle référence</span>
            </Button>
          </div>
        )}
      </FieldRow>
    </FormDialog>
  );
}

/** Où en est la facture : ce qui reste, la part déjà réglée, les règlements reçus. */
function PaymentProgress({ invoice, summary }: { invoice: Invoice; summary: InvoicePaymentSummary }) {
  const payments = invoice.payments ?? [];
  return (
    <section aria-label="Où en est cette facture" className="rounded-2xl border border-border bg-surface-sunken p-4">
      <div className="flex flex-wrap items-end justify-between gap-x-5 gap-y-1">
        <p className="text-2xl leading-tight font-bold tracking-[-0.03em] whitespace-nowrap tabular-nums">
          {formatNumberOnly(summary.remaining)}
          <span className="text-sm font-medium tracking-normal text-muted-foreground"> FCFA à recevoir</span>
        </p>
        <p className="text-sm text-muted-foreground tabular-nums">sur {formatCurrency(invoice.total)}</p>
      </div>
      <div
        role="progressbar"
        aria-label="Part réglée de la facture"
        aria-valuenow={summary.progress}
        aria-valuemin={0}
        aria-valuemax={100}
        className="mt-3 h-2 overflow-hidden rounded-full bg-neutre-soft"
      >
        <div className="h-full rounded-full bg-turquoise" style={{ width: `${summary.progress}%` }} />
      </div>
      {summary.credited > 0 && (
        <p className="flex justify-between gap-3 pt-3 text-sm">
          <span className="text-muted-foreground">Déduit par avoir</span>
          <span className="font-semibold whitespace-nowrap tabular-nums">{formatCurrency(summary.credited)}</span>
        </p>
      )}
      {payments.length > 0 && (
        <div className="pt-3">
          <h3 className="text-sm font-semibold">Historique des acomptes</h3>
          <ul className="max-h-28 overflow-y-auto pt-1 text-sm">
            {payments.map((payment) => (
              <li key={payment.id} className="flex justify-between gap-3 py-1">
                <span className="min-w-0 truncate text-muted-foreground tabular-nums">{formatDate(payment.date)}, {payment.paymentMethod}</span>
                <span className="font-semibold whitespace-nowrap tabular-nums">{formatCurrency(payment.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
