'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Input } from '@workspace/ui/components/input';
import { Label } from '@workspace/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { Info, Landmark, CreditCard } from 'lucide-react';
import { GABONESE_BANKS, PAYMENT_MODES } from '@/lib/constants/company';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepBankProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepBank({ wizard }: StepBankProps) {
  const {
    bankName,
    setBankName,
    isCustomBank,
    setIsCustomBank,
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
  } = wizard;

  return (
    <div className="space-y-4">
      <div className="bg-secondary/40 border border-border rounded-xl p-3 flex items-center gap-2.5 text-xs text-muted-foreground">
        <Info className="w-4 h-4 text-primary shrink-0" />
        <span>Facilitez le virement de vos clients en affichant votre RIB au pied de chaque document officiel.</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Établissement Bancaire avec Sélecteur Banques Gabonaises */}
        <div className="space-y-1.5 sm:col-span-2">
          <Label className="text-xs font-bold flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-primary" />
            <span>Établissement bancaire</span>
          </Label>
          <Select
            value={isCustomBank ? 'Autre' : bankName}
            onValueChange={(val) => handleSelectBank(val)}
          >
            <SelectTrigger className="bg-secondary/50 border-border text-xs h-10 w-full">
              <SelectValue placeholder="Sélectionner une banque..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {GABONESE_BANKS.map((b) => (
                <SelectItem key={b.name} value={b.name} className="text-xs">
                  {b.name} ({b.swift})
                </SelectItem>
              ))}
              <SelectItem value="Autre" className="text-xs">
                Autre établissement bancaire...
              </SelectItem>
            </SelectContent>
          </Select>

          {isCustomBank && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
              <Input
                type="text"
                value={customBankValue}
                onChange={(e) => {
                  setCustomBankValue(e.target.value);
                  setBankName(e.target.value);
                }}
                placeholder="Préciser le nom de votre banque..."
                className="bg-secondary/50 border-border text-xs mt-2 h-10"
                autoFocus
              />
            </motion.div>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bank-agency" className="text-xs font-medium">Agence</Label>
          <Input
            id="bank-agency"
            type="text"
            value={bankAgency}
            onChange={(e) => setBankAgency(e.target.value)}
            placeholder="Agence bancaire et ville de domiciliation"
            className="bg-secondary/50 border-border text-xs h-10"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="payment-mode" className="text-xs font-medium flex items-center gap-1.5">
            <CreditCard className="w-3.5 h-3.5 text-primary" />
            <span>Mode de règlement favori par défaut</span>
          </Label>
          <Select value={paymentMode} onValueChange={(val) => setPaymentMode(val)}>
            <SelectTrigger id="payment-mode" className="bg-secondary/50 border-border text-xs h-10 w-full">
              <SelectValue placeholder="Sélectionner un mode..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {PAYMENT_MODES.map((m) => (
                <SelectItem key={m} value={m} className="text-xs">
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bank-account" className="text-xs font-medium">Numéro de Compte</Label>
          <Input
            id="bank-account"
            type="text"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="Code banque, guichet, numéro de compte et clé"
            className="bg-secondary/50 border-border font-mono uppercase text-xs h-10"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="bank-swift" className="text-xs font-medium">Code SWIFT / BIC</Label>
          <Input
            id="bank-swift"
            type="text"
            value={swiftCode}
            onChange={(e) => setSwiftCode(e.target.value.toUpperCase())}
            placeholder="Code SWIFT / BIC (8 ou 11 caractères)"
            className="bg-secondary/50 border-border font-mono uppercase text-xs h-10"
          />
        </div>

        <div className="sm:col-span-2 space-y-1.5">
          <Label htmlFor="bank-iban" className="text-xs font-medium">IBAN / Clé RIB</Label>
          <Input
            id="bank-iban"
            type="text"
            value={iban}
            onChange={(e) => setIban(e.target.value.toUpperCase())}
            placeholder="Identifiant bancaire international IBAN / Clé RIB"
            className="bg-secondary/50 border-border font-mono uppercase text-xs h-10"
          />
        </div>
      </div>
    </div>
  );
}
