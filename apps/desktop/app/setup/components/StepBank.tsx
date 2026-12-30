'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@workspace/ui/components/select';
import { FieldRow } from '@/components/features/common/FieldRow';
import { GABONESE_BANKS, PAYMENT_MODES } from '@/lib/constants/company';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepBankProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

/** Mêmes champs et même ordre que « Banque et règlement » dans les paramètres. */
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
    <div className="space-y-6">
      <p className="text-pretty text-muted-foreground">
        Facultatif. Ce compte est imprimé sur vos documents, pour les règlements par virement.
      </p>

      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FieldRow id="bank-name" label="Banque" error={errors.bankName} className="col-span-full">
          {(aria) => (
            <>
              <Select value={isCustomBank ? 'Autre' : bankName} onValueChange={handleSelectBank}>
                <SelectTrigger {...(isCustomBank ? { 'aria-label': 'Banque' } : aria)} className="w-full">
                  <SelectValue placeholder="Choisir la banque" />
                </SelectTrigger>
                <SelectContent>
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
            />
          )}
        </FieldRow>
        <FieldRow id="bank-swift" label="Code SWIFT ou BIC" error={errors.swiftCode}>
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
              className="tabular-nums"
            />
          )}
        </FieldRow>

        <FieldRow id="bank-account" label="Numéro de compte" error={errors.accountNumber} className="col-span-full">
          {(aria) => (
            <Input
              {...aria}
              value={accountNumber}
              onChange={(e) => {
                setAccountNumber(e.target.value);
                clearError('accountNumber');
              }}
              placeholder="Code banque, guichet, compte et clé"
              maxLength={255}
              className="tabular-nums"
            />
          )}
        </FieldRow>
        <FieldRow id="bank-iban" label="IBAN" error={errors.iban} className="col-span-full">
          {(aria) => (
            <Input
              {...aria}
              value={iban}
              onChange={(e) => {
                setIban(e.target.value.toUpperCase());
                clearError('iban');
              }}
              placeholder="Commence par GA"
              maxLength={255}
              className="tabular-nums"
            />
          )}
        </FieldRow>

        <FieldRow id="payment-mode" label="Mode de règlement préféré" className="col-span-full">
          {(aria) => (
            <Select value={paymentMode} onValueChange={setPaymentMode}>
              <SelectTrigger {...aria} className="w-full">
                <SelectValue placeholder="Choisir un mode" />
              </SelectTrigger>
              <SelectContent>
                {PAYMENT_MODES.map((m) => (
                  <SelectItem key={m} value={m}>
                    {m}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </FieldRow>
      </div>
    </div>
  );
}
