'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { FieldRow } from '@/components/features/common/FieldRow';
import { GABONESE_BANKS, PAYMENT_MODES } from '@/lib/constants/company';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepBankProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

const FIELD_CLASS = 'bg-secondary/50 border-border';

export function StepBank({ wizard }: StepBankProps) {
  const {
    bankName,
    setBankName,
    isCustomBank,
    customBankValue,
    setCustomBankValue,
    handleSelectBank,
    bankAgency,
    setBankAgency,
    accountNumber,
    setAccountNumber,
    swiftCode,
    setSwiftCode,
    iban,
    setIban,
    paymentMode,
    setPaymentMode,
    errors,
    clearError,
  } = wizard;

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Facultatif. Ces coordonnées sont imprimées en pied de page de vos documents, pour les règlements par virement.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <FieldRow id="bank-name" label="Banque" error={errors.bankName} className="sm:col-span-2">
          {(aria) => (
            <>
              <Select value={isCustomBank ? 'Autre' : bankName} onValueChange={handleSelectBank}>
                <SelectTrigger {...(isCustomBank ? { 'aria-label': 'Banque' } : aria)} className={`w-full ${FIELD_CLASS}`}>
                  <SelectValue placeholder="Choisir la banque" />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {GABONESE_BANKS.map((b) => (
                    <SelectItem key={b.name} value={b.name}>
                      {b.name} ({b.swift})
                    </SelectItem>
                  ))}
                  <SelectItem value="Autre">Autre banque</SelectItem>
                </SelectContent>
              </Select>
              {isCustomBank && (
                <Input
                  {...aria}
                  value={customBankValue}
                  onChange={(e) => {
                    setCustomBankValue(e.target.value);
                    setBankName(e.target.value);
                    clearError('bankName');
                  }}
                  placeholder="Nom de la banque"
                  maxLength={255}
                  className={FIELD_CLASS}
                  autoFocus
                />
              )}
            </>
          )}
        </FieldRow>

        <FieldRow id="bank-agency" label="Agence" error={errors.bankAgency}>
          {(aria) => (
            <Input
              {...aria}
              value={bankAgency}
              onChange={(e) => {
                setBankAgency(e.target.value);
                clearError('bankAgency');
              }}
              placeholder="Agence et ville"
              maxLength={255}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>
        <FieldRow id="payment-mode" label="Mode de règlement préféré">
          {(aria) => (
            <Select value={paymentMode} onValueChange={setPaymentMode}>
              <SelectTrigger {...aria} className={`w-full ${FIELD_CLASS}`}>
                <SelectValue placeholder="Choisir un mode" />
              </SelectTrigger>
              <SelectContent className="bg-card border-border">
                {PAYMENT_MODES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FieldRow>

        <FieldRow id="bank-account" label="Numéro de compte" error={errors.accountNumber}>
          {(aria) => (
            <Input
              {...aria}
              value={accountNumber}
              onChange={(e) => {
                setAccountNumber(e.target.value);
                clearError('accountNumber');
              }}
              placeholder="Banque, guichet, compte, clé"
              maxLength={255}
              className={`${FIELD_CLASS} font-mono uppercase tabular-nums`}
            />
          )}
        </FieldRow>
        <FieldRow id="bank-swift" label="Code SWIFT / BIC" error={errors.swiftCode}>
          {(aria) => (
            <Input
              {...aria}
              value={swiftCode}
              onChange={(e) => {
                setSwiftCode(e.target.value.toUpperCase());
                clearError('swiftCode');
              }}
              placeholder="8 ou 11 caractères"
              maxLength={255}
              className={`${FIELD_CLASS} font-mono uppercase tabular-nums`}
            />
          )}
        </FieldRow>
        <FieldRow id="bank-iban" label="IBAN" error={errors.iban} className="sm:col-span-2">
          {(aria) => (
            <Input
              {...aria}
              value={iban}
              onChange={(e) => {
                setIban(e.target.value.toUpperCase());
                clearError('iban');
              }}
              maxLength={255}
              className={`${FIELD_CLASS} font-mono uppercase tabular-nums`}
            />
          )}
        </FieldRow>
      </div>
    </div>
  );
}
