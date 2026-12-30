"use client"

import * as React from "react"
import { Input } from "@workspace/ui/components/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@workspace/ui/components/select"
import { FieldRow } from "@/components/features/common/FieldRow"
import { SectionCard } from "@/components/features/common/SectionCard"
import { GABONESE_BANKS, PAYMENT_MODES } from "@/lib/constants/company"
import type { Settings } from "@/lib/store"
import { applyListedBank } from "@/lib/utils/company-identifiers"
import { readPaymentMode, writePaymentMode } from "@/lib/utils/payment-terms"

interface BankSettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors?: Record<string, string[]>
  setErrors?: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

export function BankSettingsTab({ formData, setFormData, errors = {}, setErrors, isAdmin }: BankSettingsTabProps) {
  const isKnownBank = GABONESE_BANKS.some((b) => b.name === formData.bankName)
  const [customChosen, setCustomChosen] = React.useState(false)
  // Une banque hors liste reste « Autre », même si elle arrive après l'ouverture de l'écran (synchronisation).
  const isCustomBank = !isKnownBank && (customChosen || Boolean(formData.bankName))
  const setField = (field: keyof Settings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors?.((prev) => {
      if (!prev[field]) return prev
      const { [field]: _fixed, ...rest } = prev
      return rest
    })
  }

  const handleBankSelect = (bank: string) => {
    if (bank === "Autre") {
      setCustomChosen(true)
      setField("bankName", "")
      return
    }
    setCustomChosen(false)
    setFormData((prev) => ({ ...prev, ...applyListedBank(prev, bank) }))
  }

  return (
    <div className="space-y-5">
      <SectionCard title="Compte bancaire" hint="Imprimé sur vos documents, pour les règlements par virement." className="@container/formulaire">
        <div className="grid gap-x-4 gap-y-5 pt-3 @min-[330px]/formulaire:grid-cols-2">
          <FieldRow id="bank-name" label="Banque" error={errors.bankName?.[0]} className="col-span-full">
            {(aria) => (
              <>
                <Select value={isCustomBank || customChosen ? "Autre" : formData.bankName || ""} onValueChange={handleBankSelect} disabled={!isAdmin}>
                  <SelectTrigger {...(isCustomBank ? { "aria-label": "Banque" } : aria)} className="w-full">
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
                    value={formData.bankName || ""}
                    onChange={(e) => setField("bankName", e.target.value)}
                    placeholder="Nom de la banque"
                    disabled={!isAdmin}
                  />
                )}
              </>
            )}
          </FieldRow>

          <FieldRow id="bank-agency" label="Agence" error={errors.bankAgency?.[0]}>
            {(aria) => (
              <Input
                {...aria}
                value={formData.bankAgency || ""}
                onChange={(e) => setField("bankAgency", e.target.value)}
                placeholder="Agence et ville"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="bank-swift" label="Code SWIFT ou BIC" error={errors.swiftCode?.[0]}>
            {(aria) => (
              <Input
                {...aria}
                value={formData.swiftCode || ""}
                onChange={(e) => setField("swiftCode", e.target.value.toUpperCase())}
                placeholder="8 ou 11 caractères"
                className="tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="bank-account" label="Numéro de compte" error={errors.accountNumber?.[0]} className="col-span-full">
            {(aria) => (
              <Input
                {...aria}
                value={formData.accountNumber || ""}
                onChange={(e) => setField("accountNumber", e.target.value)}
                placeholder="Code banque, guichet, compte et clé"
                className="tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="bank-iban" label="IBAN" error={errors.iban?.[0]} className="col-span-full">
            {(aria) => (
              <Input
                {...aria}
                value={formData.iban || ""}
                onChange={(e) => setField("iban", e.target.value.toUpperCase())}
                placeholder="Commence par GA"
                className="tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
        </div>
      </SectionCard>

      <SectionCard title="Règlement" hint="S'ajoute aux mentions légales de «&nbsp;Factures et numéros&nbsp;».">
        <FieldRow id="payment-mode" label="Mode de règlement préféré" className="pt-3">
          {(aria) => (
            <Select
              value={readPaymentMode(formData.mentionsLegales) ?? ""}
              onValueChange={(mode) => setField("mentionsLegales", writePaymentMode(formData.mentionsLegales, mode))}
              disabled={!isAdmin}
            >
              <SelectTrigger {...aria} className="w-full">
                <SelectValue placeholder="Non précisé" />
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
      </SectionCard>
    </div>
  )
}
