"use client"

import * as React from "react"
import { Landmark, CreditCard } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@workspace/ui/components/card"
import { Input } from "@workspace/ui/components/input"
import { Label } from "@workspace/ui/components/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@workspace/ui/components/select"
import { GABONESE_BANKS, PAYMENT_MODES } from "@/lib/constants/company"
import type { Settings } from "@/lib/store"

interface BankSettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  isAdmin: boolean
}

export function BankSettingsTab({ formData, setFormData, isAdmin }: BankSettingsTabProps) {
  const isKnownBank = GABONESE_BANKS.some((b) => b.name === formData.bankName)
  const [isCustomBank, setIsCustomBank] = React.useState(!isKnownBank && Boolean(formData.bankName))

  const handleBankSelect = (bank: string) => {
    if (bank === "Autre") {
      setIsCustomBank(true)
    } else {
      setIsCustomBank(false)
      const found = GABONESE_BANKS.find((b) => b.name === bank)
      setFormData((prev) => ({
        ...prev,
        bankName: bank,
        swiftCode: found ? found.swift : prev.swiftCode,
        accountNumber: !prev.accountNumber && found ? found.ribPrefix : prev.accountNumber,
      }))
    }
  }

  return (
    <Card className="bg-card border-border shadow-sm">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Landmark className="w-5 h-5 text-primary" />
          <CardTitle className="text-lg">Coordonnées bancaires</CardTitle>
        </div>
        <CardDescription>Mentions bancaires pour les règlements par virement et modes de paiement (affichées en pied de page)</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2 md:col-span-2">
            <Label className="flex items-center gap-1.5">
              <Landmark className="w-3.5 h-3.5 text-primary" />
              <span>Établissement bancaire</span>
            </Label>
            <Select
              value={isCustomBank ? "Autre" : formData.bankName || ""}
              onValueChange={handleBankSelect}
              disabled={!isAdmin}
            >
              <SelectTrigger className="bg-secondary/50 border-border text-xs">
                <SelectValue placeholder="Sélectionner un établissement bancaire..." />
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
              <Input
                value={formData.bankName || ""}
                onChange={(e) => setFormData((prev) => ({ ...prev, bankName: e.target.value }))}
                className="bg-secondary/50 border-border text-xs mt-2"
                placeholder="Préciser le nom de votre banque..."
                disabled={!isAdmin}
                autoFocus
              />
            )}
          </div>

          <div className="space-y-2">
            <Label>Agence</Label>
            <Input
              value={formData.bankAgency || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, bankAgency: e.target.value }))}
              className="bg-secondary/50 border-border text-xs"
              placeholder="Agence bancaire et ville de domiciliation"
              disabled={!isAdmin}
            />
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <span>Mode de règlement favori par défaut</span>
            </Label>
            <Select
              value={PAYMENT_MODES.find((m) => (formData.mentionsLegales || "").includes(m)) || "Virement Bancaire"}
              onValueChange={(mode) => {
                const current = formData.mentionsLegales || ""
                const hasMode = PAYMENT_MODES.some((m) => current.includes(m))
                let updated = current
                if (hasMode) {
                  for (const m of PAYMENT_MODES) updated = updated.replace(m, mode)
                } else {
                  updated = current.trim() ? `${current}\nMode de règlement favori : ${mode}` : `Mode de règlement favori : ${mode}`
                }
                setFormData((prev) => ({ ...prev, mentionsLegales: updated }))
              }}
              disabled={!isAdmin}
            >
              <SelectTrigger className="bg-secondary/50 border-border text-xs">
                <SelectValue placeholder="Sélectionner un mode de règlement..." />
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

          <div className="space-y-2">
            <Label>N° de compte</Label>
            <Input
              value={formData.accountNumber || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, accountNumber: e.target.value }))}
              className="bg-secondary/50 border-border font-mono uppercase tabular-nums text-xs"
              placeholder="Code banque, guichet, numéro de compte et clé"
              disabled={!isAdmin}
            />
          </div>

          <div className="space-y-2">
            <Label>Code SWIFT / BIC</Label>
            <Input
              value={formData.swiftCode || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, swiftCode: e.target.value.toUpperCase() }))}
              className="bg-secondary/50 border-border font-mono uppercase text-xs"
              placeholder="Code SWIFT / BIC (8 ou 11 caractères)"
              disabled={!isAdmin}
            />
          </div>

          <div className="md:col-span-2 space-y-2">
            <Label>IBAN / Clé RIB</Label>
            <Input
              value={formData.iban || ""}
              onChange={(e) => setFormData((prev) => ({ ...prev, iban: e.target.value.toUpperCase() }))}
              className="bg-secondary/50 border-border font-mono uppercase tabular-nums text-xs"
              placeholder="Identifiant bancaire international IBAN / Clé RIB"
              disabled={!isAdmin}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
