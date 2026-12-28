"use client"

import * as React from "react"
import { Landmark } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { FieldRow } from "@/components/features/common/FieldRow"
import { GABONESE_BANKS, PAYMENT_MODES } from "@/lib/constants/company"
import { applyListedBank } from "@/lib/utils/company-identifiers"
import { readPaymentMode, writePaymentMode } from "@/lib/utils/payment-terms"
import type { Settings } from "@/lib/store"

interface BankSettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors?: Record<string, string[]>
  isAdmin: boolean
}

export function BankSettingsTab({ formData, setFormData, errors = {}, isAdmin }: BankSettingsTabProps) {
  const isKnownBank = GABONESE_BANKS.some((b) => b.name === formData.bankName)
  const [customChosen, setCustomChosen] = React.useState(false)
  // Une banque hors liste reste « Autre », même si elle arrive après l'ouverture de l'écran (synchronisation).
  const isCustomBank = !isKnownBank && (customChosen || Boolean(formData.bankName))
  const setField = (field: keyof Settings, value: string) => setFormData((prev) => ({ ...prev, [field]: value }))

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
    <Card className="bg-card border-border shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Landmark className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Coordonnées bancaires</CardTitle>
        </div>
        <CardDescription>Imprimées en pied de page de vos documents, pour les règlements par virement</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FieldRow id="bank-name" label="Banque" error={errors.bankName?.[0]} className="md:col-span-2">
            {(aria) => (
              <>
                <Select value={isCustomBank || customChosen ? "Autre" : formData.bankName || ""} onValueChange={handleBankSelect} disabled={!isAdmin}>
                  <SelectTrigger {...(isCustomBank ? { "aria-label": "Banque" } : aria)} className="w-full bg-secondary/50 border-border">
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
                    value={formData.bankName || ""}
                    onChange={(e) => setField("bankName", e.target.value)}
                    className="bg-secondary/50 border-border"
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
                placeholder="Agence et ville de domiciliation"
                className="bg-secondary/50 border-border"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="payment-mode" label="Mode de règlement préféré" hint="S'inscrit dans les mentions légales (onglet Facturation)">
            {(aria) => (
              <Select
                value={readPaymentMode(formData.mentionsLegales) ?? ""}
                onValueChange={(mode) => setField("mentionsLegales", writePaymentMode(formData.mentionsLegales, mode))}
                disabled={!isAdmin}
              >
                <SelectTrigger {...aria} className="w-full bg-secondary/50 border-border">
                  <SelectValue placeholder="Non précisé" />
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
          <FieldRow id="bank-account" label="Numéro de compte" error={errors.accountNumber?.[0]}>
            {(aria) => (
              <Input
                {...aria}
                value={formData.accountNumber || ""}
                onChange={(e) => setField("accountNumber", e.target.value)}
                placeholder="Code banque, guichet, compte et clé"
                className="bg-secondary/50 border-border font-mono uppercase tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="bank-swift" label="Code SWIFT / BIC" error={errors.swiftCode?.[0]}>
            {(aria) => (
              <Input
                {...aria}
                value={formData.swiftCode || ""}
                onChange={(e) => setField("swiftCode", e.target.value.toUpperCase())}
                placeholder="8 ou 11 caractères"
                className="bg-secondary/50 border-border font-mono uppercase tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
          <FieldRow id="bank-iban" label="IBAN" error={errors.iban?.[0]} className="md:col-span-2">
            {(aria) => (
              <Input
                {...aria}
                value={formData.iban || ""}
                onChange={(e) => setField("iban", e.target.value.toUpperCase())}
                className="bg-secondary/50 border-border font-mono uppercase tabular-nums"
                disabled={!isAdmin}
              />
            )}
          </FieldRow>
        </div>
      </CardContent>
    </Card>
  )
}
