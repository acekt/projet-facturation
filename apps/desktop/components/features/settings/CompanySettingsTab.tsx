"use client"

import * as React from "react"
import { Building2, CloudUpload, X } from "lucide-react"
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
import { FieldRow } from "@/components/features/common/FieldRow"
import { OHADA_LEGAL_FORMS, GABON_CITIES, replaceCompanyCity } from "@/lib/constants/company"
import { cn } from "@/lib/utils"
import { LOGO_ACCEPT, LOGO_HINT, readLogoFile } from "@/lib/utils/logo-file"
import { toast } from "sonner"
import type { Settings } from "@/lib/store"

interface CompanySettingsTabProps {
  formData: Settings
  setFormData: React.Dispatch<React.SetStateAction<Settings>>
  errors: Record<string, string[]>
  setErrors: React.Dispatch<React.SetStateAction<Record<string, string[]>>>
  isAdmin: boolean
}

export function CompanySettingsTab({
  formData,
  setFormData,
  errors,
  setErrors,
  isAdmin,
}: CompanySettingsTabProps) {
  const [isDragging, setIsDragging] = React.useState(false)
  const isListedLegalForm = OHADA_LEGAL_FORMS.some((f) => f.value === formData.legalForm && f.value !== 'Autre')
  // Déduit de la valeur : la liste suit aussi un réglage reçu par la synchronisation.
  const isCustomLegalForm = !isListedLegalForm
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const effectiveLogo = formData.logo || "/logo.png"
  // Même condition que la fenêtre d'envoi : sans mot de passe enregistré, aucun e-mail ne part.
  const isSmtpConfigured = Boolean(
    formData.smtpHost?.trim() && formData.smtpUser?.trim() && (formData.smtpPassConfigured ?? formData.smtpPass)
  )

  const setField = (field: keyof Settings, value: string) => {
    setFormData((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const { [field]: _fixed, ...rest } = prev
      return rest
    })
  }

  const validateAndUpload = async (file: File) => {
    const result = await readLogoFile(file)
    if (result.ok) setField("logo", result.dataUrl)
    else toast.error(result.error)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) void validateAndUpload(file)
    // Sans cette remise à zéro, choisir deux fois le même fichier ne faisait rien.
    e.target.value = ""
  }

  const onDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    if (isAdmin) setIsDragging(true)
  }

  const onDragLeave = () => {
    setIsDragging(false)
  }

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
    if (!isAdmin) return
    const file = e.dataTransfer.files?.[0]
    if (file) void validateAndUpload(file)
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start w-full">
      {/* 1. Identité de l'entreprise — Pleine Largeur (12 colonnes, aucune troncature) */}
      <Card className="col-span-1 xl:col-span-12 w-full bg-card border-border shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <CardTitle className="text-lg font-semibold">Identité de l'entreprise</CardTitle>
            </div>
            <CardDescription>
              Informations légales, coordonnées et logo imprimés sur vos documents
            </CardDescription>
          </div>

          {/* Badge DevSecOps : Statut de l'infrastructure SMTP serveur */}
          <div
            data-testid="smtp-env-status-badge"
            className={cn(
              "inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium border shrink-0 transition-colors",
              isSmtpConfigured
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
                : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30"
            )}
          >
            {isSmtpConfigured ? (
              <>
                <span className="inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                <span>Envoi d&apos;e-mails actif</span>
              </>
            ) : (
              <>
                <span className="inline-flex rounded-full h-2 w-2 bg-amber-500" />
                <span>Envoi d&apos;e-mails à configurer depuis « Envoyer » sur un document</span>
              </>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-8 pt-6">
          <div className="flex flex-col lg:flex-row gap-8 items-start">
            {/* Logo de l'entreprise */}
            <div className="space-y-3 w-full lg:w-64 shrink-0">
              <Label className="text-muted-foreground">Logo de l&apos;entreprise</Label>
              <div
                role={isAdmin ? "button" : undefined}
                tabIndex={isAdmin ? 0 : undefined}
                aria-label={isAdmin ? "Choisir le logo de l'entreprise" : undefined}
                onClick={() => isAdmin && fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (isAdmin && (e.key === "Enter" || e.key === " ")) {
                    e.preventDefault()
                    fileInputRef.current?.click()
                  }
                }}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                className={cn(
                  "relative aspect-square rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center text-center p-4 overflow-hidden",
                  isAdmin ? "cursor-pointer" : "cursor-default",
                  isDragging ? "border-primary bg-primary/5 scale-[1.02]" : "border-border bg-secondary/30",
                  isAdmin && "hover:border-primary/50 hover:bg-secondary/50 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                  effectiveLogo && "border-solid border-primary/20 bg-white dark:bg-slate-950"
                )}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept={LOGO_ACCEPT}
                  tabIndex={-1}
                  aria-hidden="true"
                  className="absolute inset-0 opacity-0 cursor-pointer pointer-events-none"
                  disabled={!isAdmin}
                />

                {effectiveLogo ? (
                  <div className="group w-full h-full flex flex-col items-center justify-center gap-2 relative">
                    <img
                      src={effectiveLogo}
                      alt="Logo preview"
                      className="max-h-full max-w-full object-contain drop-shadow-sm"
                    />
                    {isAdmin && (
                      <div className="absolute inset-0 bg-black/50 text-white rounded-xl opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-xs backdrop-blur-xs font-medium">
                        <CloudUpload className="w-5 h-5 mb-1" />
                        <span>{formData.logo ? "Remplacer le logo" : "Modifier le logo"}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-muted-foreground p-2">
                    <CloudUpload className="w-8 h-8 stroke-1" />
                    <div className="text-xs space-y-1">
                      <p className="font-medium text-foreground">Cliquez pour importer</p>
                      <p className="text-[10px]">ou glissez-déposez votre logo</p>
                      <p className="text-[10px] text-muted-foreground">{LOGO_HINT}</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-col gap-0.5 text-[11px] text-muted-foreground px-1">
                <span>{formData.logo ? "Logo personnalisé" : "Logo par défaut"}</span>
                <span>{LOGO_HINT}</span>
              </div>

              {isAdmin && formData.logo && (
                <button
                  type="button"
                  onClick={() => setField("logo", "")}
                  className="text-xs text-destructive hover:underline flex items-center gap-1.5 cursor-pointer mt-1"
                >
                  <X className="w-3.5 h-3.5" /> Supprimer le logo
                </button>
              )}
              {errors.logo?.[0] && <p role="alert" className="text-xs text-destructive">{errors.logo[0]}</p>}
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 w-full min-w-0">
              <FieldRow id="company-name" label="Nom commercial et raison sociale" required error={errors.companyName?.[0]} className="md:col-span-2">
                {(aria) => (
                  <Input
                    {...aria}
                    value={formData.companyName || ""}
                    onChange={(e) => setField("companyName", e.target.value)}
                    placeholder="Nom officiel de l'entreprise"
                    maxLength={255}
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>

              <FieldRow id="legal-form" label="Forme juridique" required error={errors.legalForm?.[0]}>
                {(aria) => (
                  <>
                    <Select
                      value={isListedLegalForm ? formData.legalForm : 'Autre'}
                      onValueChange={(val) => setField("legalForm", val === 'Autre' ? "" : val)}
                      disabled={!isAdmin}
                    >
                      <SelectTrigger {...(isCustomLegalForm ? { "aria-label": "Forme juridique" } : aria)} className="w-full min-w-0 bg-secondary/50 border-border">
                        <SelectValue placeholder="Choisir la forme juridique" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-border">
                        {OHADA_LEGAL_FORMS.map((form) => (
                          <SelectItem key={form.value} value={form.value}>
                            {form.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {isCustomLegalForm && (
                      <Input
                        {...aria}
                        value={formData.legalForm || ""}
                        onChange={(e) => setField("legalForm", e.target.value)}
                        className="bg-secondary/50 border-border"
                        placeholder="Préciser la forme juridique"
                        maxLength={255}
                        disabled={!isAdmin}
                      />
                    )}
                  </>
                )}
              </FieldRow>

              <FieldRow id="company-email" label="E-mail de l'entreprise" error={errors.email?.[0]} hint="Affiché sur les devis et factures">
                {(aria) => (
                  <Input
                    {...aria}
                    type="email"
                    value={formData.email || ""}
                    onChange={(e) => setField("email", e.target.value)}
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>

              <FieldRow id="company-phone" label="Téléphone" error={errors.phone?.[0]}>
                {(aria) => (
                  <Input
                    {...aria}
                    type="tel"
                    value={formData.phone || ""}
                    onChange={(e) => setField("phone", e.target.value)}
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>

              <FieldRow id="company-nif" label="NIF" hint="Numéro d'identification fiscale" error={errors.nif?.[0]}>
                {(aria) => (
                  <Input
                    {...aria}
                    value={formData.nif || ""}
                    onChange={(e) => setField("nif", e.target.value)}
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>

              <FieldRow id="company-rccm" label="RCCM" hint="Registre du commerce" error={errors.rccm?.[0]}>
                {(aria) => (
                  <Input
                    {...aria}
                    value={formData.rccm || ""}
                    onChange={(e) => setField("rccm", e.target.value)}
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>

              <FieldRow id="company-city" label="Ville du siège">
                {(aria) => (
                  <Select
                    value={GABON_CITIES.find((c) => (formData.address || "").toLowerCase().includes(c.toLowerCase())) || ""}
                    onValueChange={(city) => setField("address", replaceCompanyCity(formData.address, city))}
                    disabled={!isAdmin}
                  >
                    <SelectTrigger {...aria} className="w-full min-w-0 bg-secondary/50 border-border">
                      <SelectValue placeholder="Choisir la ville" />
                    </SelectTrigger>
                    <SelectContent className="bg-card border-border">
                      {GABON_CITIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </FieldRow>

              <FieldRow id="company-address" label="Adresse complète" error={errors.address?.[0]} className="md:col-span-2">
                {(aria) => (
                  <Input
                    {...aria}
                    value={formData.address || ""}
                    onChange={(e) => setField("address", e.target.value)}
                    placeholder="Quartier, rue, ville"
                    className="bg-secondary/50 border-border"
                    disabled={!isAdmin}
                  />
                )}
              </FieldRow>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
