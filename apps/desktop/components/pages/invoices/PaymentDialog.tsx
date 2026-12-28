"use client";

import * as React from "react";
import { RefreshCw } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@workspace/ui/components/dialog";
import { Button } from "@workspace/ui/components/button";
import { Input } from "@workspace/ui/components/input";
import { Label } from "@workspace/ui/components/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select";
import { DatePicker } from "@workspace/ui/components/date-picker";
import { EditableSelect } from "@/components/features/common/EditableSelect";
import { DEFAULT_PAYMENT_METHODS } from "@/lib/constants/payment-methods";
import { formatCurrency, formatDate, formatNumberOnly, getLocalTodayIso, parseDateInputToIso } from "@/lib/utils";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";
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

const Progress = ({ value }: { value: number }) => (
  <div
    className="w-full bg-secondary overflow-hidden rounded-full h-2"
    role="progressbar"
    aria-label="Part réglée de la facture"
    aria-valuenow={value}
    aria-valuemin={0}
    aria-valuemax={100}
  >
    <div className="h-full bg-primary transition-all" style={{ width: `${value}%` }} />
  </div>
);

/** Montant saisi : chiffres seulement (le FCFA n'a pas de centimes), espaces tolérés. */
function parseAmount(raw: string): number {
  const digits = raw.replace(/\D/g, "");
  return digits === "" ? NaN : Number(digits);
}

export function getPaymentAmountError(raw: string, remaining: number): string | null {
  const amount = parseAmount(raw);
  if (Number.isNaN(amount)) return "Saisissez le montant reçu.";
  if (amount <= 0) return "Le montant doit être supérieur à 0.";
  if (amount > remaining) return `Le montant dépasse le reste à payer (${formatCurrency(remaining)}).`;
  return null;
}

export function PaymentDialog({ isOpen, onOpenChange, invoice, creditNotes = [], onSubmit }: PaymentDialogProps) {
  const summary = invoice ? getInvoicePaymentSummary(invoice, creditNotes) : null;
  const remaining = summary?.remaining ?? 0;

  const [paymentType, setPaymentType] = React.useState<"full" | "acompte">("full");
  const [amount, setAmount] = React.useState("");
  const [method, setMethod] = React.useState("Espèces");
  const [date, setDate] = React.useState(getLocalTodayIso);
  const [reference, setReference] = React.useState("");
  const [referenceIsAuto, setReferenceIsAuto] = React.useState(true);
  const [showErrors, setShowErrors] = React.useState(false);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const submitLockRef = React.useRef(false);
  const amountRef = React.useRef<HTMLInputElement>(null);

  // Formulaire neuf à chaque ouverture : rien ne reste de la facture précédente.
  const invoiceId = invoice?.id;
  React.useEffect(() => {
    if (!isOpen) return;
    const today = getLocalTodayIso();
    setPaymentType("full");
    setAmount("");
    setMethod("Espèces");
    setDate(today);
    setReference(generateAutoPaymentReference(today));
    setReferenceIsAuto(true);
    setShowErrors(false);
  }, [isOpen, invoiceId]);

  const effectiveAmount = paymentType === "full" ? String(remaining) : amount;
  const amountError = getPaymentAmountError(effectiveAmount, remaining);
  const payments = invoice?.payments ?? [];

  const handleDateChange = (iso: string) => {
    setDate(iso);
    // La référence générée porte la date du paiement ; une référence saisie à la main n'est jamais remplacée.
    if (referenceIsAuto) setReference(generateAutoPaymentReference(iso));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitLockRef.current) return;
    if (amountError || !date) {
      setShowErrors(true);
      amountRef.current?.focus();
      return;
    }
    submitLockRef.current = true;
    setIsSubmitting(true);
    try {
      const ok = await onSubmit({
        amount: parseAmount(effectiveAmount),
        paymentMethod: method || "Espèces",
        date,
        reference: reference.trim(),
      });
      if (ok) onOpenChange(false);
    } finally {
      submitLockRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (open || !submitLockRef.current) onOpenChange(open); }}>
      <DialogContent className="bg-card border-border" side="right">
        <DialogHeader>
          <DialogTitle className="text-foreground">Enregistrer un règlement</DialogTitle>
          <DialogDescription>
            {invoice ? (
              <>
                Facture <span className="font-mono">{invoice.number}</span> · {invoice.clientName}
              </>
            ) : (
              "Enregistrement d'un règlement"
            )}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} noValidate className="space-y-4 py-4">
          {invoice && summary && (
            <div className="p-3 bg-secondary/30 rounded-lg border border-border/50 space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-muted-foreground font-medium">Progression du règlement</span>
                <span className="font-bold text-primary tabular-nums">{summary.progress} %</span>
              </div>
              <Progress value={summary.progress} />
              <div className="flex justify-between text-xs pt-1">
                <span className="text-muted-foreground">Reste à payer</span>
                <span className="font-bold text-foreground tabular-nums">{formatCurrency(remaining)}</span>
              </div>
              {summary.credited > 0 && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Avoirs déduits</span>
                  <span className="font-semibold tabular-nums">-{formatCurrency(summary.credited)}</span>
                </div>
              )}
              {payments.length > 0 && (
                <div className="pt-2 mt-1 border-t border-border/40 space-y-1.5">
                  <span className="text-xs font-semibold text-muted-foreground">Historique des acomptes</span>
                  {payments.map((p) => (
                    <div key={p.id} className="flex justify-between gap-3 text-xs">
                      <span className="tabular-nums">
                        {formatDate(p.date)} ({p.paymentMethod})
                      </span>
                      <span className="font-semibold tabular-nums whitespace-nowrap">{formatCurrency(p.amount)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="payment-type" className="text-muted-foreground">Type de règlement</Label>
            <Select value={paymentType} onValueChange={(value) => setPaymentType(value as "full" | "acompte")} disabled={isSubmitting}>
              <SelectTrigger id="payment-type" className="w-full h-10">
                <SelectValue placeholder="Sélectionner..." />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                <SelectItem value="full">Solde complet</SelectItem>
                <SelectItem value="acompte">Acompte ou règlement partiel</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="payment-amount" className="text-muted-foreground">
              Montant reçu (FCFA) <span className="text-destructive">*</span>
            </Label>
            <Input
              ref={amountRef}
              id="payment-amount"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              placeholder={`Maximum ${formatCurrency(remaining)}`}
              value={paymentType === "full" ? formatNumberOnly(remaining) : amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^\d\s]/g, ""))}
              onBlur={() => {
                const parsed = parseAmount(amount);
                if (!Number.isNaN(parsed)) setAmount(formatNumberOnly(parsed));
              }}
              className="h-11 font-bold text-lg tabular-nums"
              disabled={paymentType === "full" || isSubmitting}
              aria-invalid={Boolean(amountError) && (showErrors || amount !== "") && paymentType === "acompte"}
              aria-describedby="payment-amount-help"
            />
            <p id="payment-amount-help" className="text-xs" aria-live="polite">
              {paymentType === "acompte" && amountError && (showErrors || amount !== "") ? (
                <span className="text-destructive font-medium">{amountError}</span>
              ) : (
                <span className="text-muted-foreground">
                  {paymentType === "full" ? "La facture sera soldée." : `Reste à payer : ${formatCurrency(remaining)}`}
                </span>
              )}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="payment-date" className="text-muted-foreground">
              Date du règlement <span className="text-destructive">*</span>
            </Label>
            <DatePicker
              id="payment-date"
              label="Date du règlement"
              value={date}
              onChange={handleDateChange}
              max={getLocalTodayIso()}
              placeholder="JJ/MM/AAAA"
              disabled={isSubmitting}
              className="h-10 bg-background"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="payment-method" className="text-muted-foreground">Mode de règlement</Label>
            <EditableSelect
              id="payment-method"
              groupKey="payment_method"
              value={method}
              onChange={setMethod}
              defaultOptions={[...DEFAULT_PAYMENT_METHODS]}
              placeholder="Sélectionner un mode de règlement"
              addPlaceholder="Nouveau mode de règlement..."
              disabled={isSubmitting}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="payment-reference" className="text-muted-foreground">Référence</Label>
            <div className="flex items-center gap-2">
              <Input
                id="payment-reference"
                type="text"
                placeholder="N° de chèque, de virement ou de transaction"
                value={reference}
                maxLength={100}
                onChange={(e) => {
                  setReference(e.target.value);
                  setReferenceIsAuto(false);
                }}
                className="h-10 font-mono text-sm"
                disabled={isSubmitting}
                aria-describedby="payment-reference-help"
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Générer une nouvelle référence"
                title="Générer une nouvelle référence"
                disabled={isSubmitting}
                onClick={() => {
                  setReference(generateAutoPaymentReference(date));
                  setReferenceIsAuto(true);
                }}
                className="h-10 w-10 shrink-0"
              >
                <RefreshCw className="w-4 h-4 text-muted-foreground" />
              </Button>
            </div>
            <p id="payment-reference-help" className="text-xs text-muted-foreground">
              Générée automatiquement. Remplacez-la par le numéro du chèque ou de la transaction si vous l&apos;avez.
            </p>
          </div>

          <Button type="submit" className="w-full font-semibold h-11 cursor-pointer" disabled={isSubmitting || !invoice || remaining <= 0}>
            {isSubmitting ? "Enregistrement…" : "Enregistrer le règlement"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
