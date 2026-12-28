'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import { Textarea } from '@workspace/ui/components/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { FieldRow } from '@/components/features/common/FieldRow';
import { NumberField } from '@/components/features/common/NumberField';
import { NumberingPreview } from '@/components/features/settings/NumberingPreview';
import { TAX_REGIMES, PAYMENT_DELAYS } from '@/lib/constants/company';
import { sanitizeNumberingCode } from '@/lib/utils/company-identifiers';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepBillingProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

const FIELD_CLASS = 'bg-secondary/50 border-border';

export function StepBilling({ wizard }: StepBillingProps) {
  const {
    companyCode,
    setCompanyCode,
    setIsCodeCustom,
    computedInvoicePrefix,
    computedQuotePrefix,
    taxRegime,
    handleSelectTaxRegime,
    tvaRate,
    setTvaRate,
    cssRate,
    setCssRate,
    tpsRate,
    setTpsRate,
    paymentDelay,
    setPaymentDelay,
    mentionsLegales,
    setMentionsLegales,
    errors,
    clearError,
  } = wizard;

  const rates = [
    { field: 'tvaRate', id: 'tva-rate', label: 'TVA (%)', value: tvaRate, set: setTvaRate, hint: 'Taux standard : 18 %' },
    { field: 'cssRate', id: 'css-rate', label: 'CSS (%)', value: cssRate, set: setCssRate, hint: 'Solidarité : 1 %' },
    { field: 'tpsRate', id: 'tps-rate', label: 'TPS (%)', value: tpsRate, set: setTpsRate, hint: 'Services : 9,5 %' },
  ];

  return (
    <div className="space-y-5">
      <FieldRow
        id="company-code"
        label="Code de l'entreprise"
        required
        error={errors.companyCode}
        hint="Repris dans le numéro de chaque document. Proposé à partir du nom de l'entreprise."
      >
        {(aria) => (
          <Input
            {...aria}
            value={companyCode}
            onChange={(e) => {
              const code = sanitizeNumberingCode(e.target.value);
              // Champ vidé : on reprend la proposition automatique au prochain changement de nom.
              setIsCodeCustom(code !== '');
              setCompanyCode(code);
              clearError('companyCode');
            }}
            maxLength={12}
            className={`${FIELD_CLASS} font-mono uppercase`}
          />
        )}
      </FieldRow>

      <NumberingPreview companyCode={companyCode} invoicePrefix={computedInvoicePrefix} quotePrefix={computedQuotePrefix} />

      <FieldRow id="tax-regime" label="Régime fiscal" hint="Détermine les taxes cochées sur un nouveau devis ou une nouvelle facture">
        {(aria) => (
          <Select value={taxRegime} onValueChange={handleSelectTaxRegime}>
            <SelectTrigger {...aria} className={`w-full ${FIELD_CLASS}`}>
              <SelectValue placeholder="Choisir le régime fiscal" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {TAX_REGIMES.map((r) => (
                <SelectItem key={r.id} value={r.id} disabled={r.id === 'custom'}>
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FieldRow>

      <div className="grid grid-cols-3 gap-4">
        {rates.map((rate) => (
          <FieldRow key={rate.field} id={rate.id} label={rate.label} error={errors[rate.field]} hint={rate.hint}>
            {(aria) => (
              <NumberField
                {...aria}
                decimals
                value={rate.value}
                onValueChange={(value) => {
                  rate.set(value);
                  clearError(rate.field);
                }}
                className={`${FIELD_CLASS} tabular-nums`}
              />
            )}
          </FieldRow>
        ))}
      </div>

      <FieldRow id="payment-delay" label="Délai de règlement" hint="Donne l'échéance des nouvelles factures">
        {(aria) => (
          <Select value={paymentDelay} onValueChange={setPaymentDelay}>
            <SelectTrigger {...aria} className={`w-full ${FIELD_CLASS}`}>
              <SelectValue placeholder="Choisir le délai" />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {PAYMENT_DELAYS.map((d) => (
                <SelectItem key={d} value={d}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </FieldRow>

      <FieldRow
        id="mentions-legales"
        label="Conditions et mentions légales"
        optional
        error={errors.mentionsLegales}
        hint="Reprises dans les notes des nouveaux devis et factures"
      >
        {(aria) => (
          <Textarea
            {...aria}
            value={mentionsLegales}
            onChange={(e) => {
              setMentionsLegales(e.target.value);
              clearError('mentionsLegales');
            }}
            maxLength={4500}
            className={`${FIELD_CLASS} min-h-[80px]`}
          />
        )}
      </FieldRow>
    </div>
  );
}
