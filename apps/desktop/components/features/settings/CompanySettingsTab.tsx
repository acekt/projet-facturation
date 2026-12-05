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
import { OHADA_LEGAL_FORMS, GABON_CITIES } from "@/lib/constants/company"
import { cn } from "@/lib/utils"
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
  const [isCustomLegalForm, setIsCustomLegalForm] = React.useState(
    !OHADA_LEGAL_FORMS.some((f) => f.value === formData.legalForm && f.value !== 'Autre')
  )
  const fileInputRef = React.useRef<HTMLInputElement>(null)

  const effectiveLogo = formData.logo || "/logo.png"
  const isSmtpConfigured = Boolean(formData.smtpHost?.trim() && formData.smtpUser?.trim());

  const validateAndUpload = (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Le fichier est trop volumineux (max 2 Mo)")
      return
    }
    const allowedTypes = ['image/png', 'image/jpeg', 'image/svg+xml']
    if (!allowedTypes.includes(file.type)) {
      toast.error("Format non supporté (PNG, JPG, SVG uniquement)")
      return
    }

    const reader = new FileReader()
    reader.onloadend = () => {
      setFormData((prev) => ({ ...prev, logo: reader.result as string }))
    }
    reader.readAsDataURL(file)
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) validateAndUpload(file)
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
    if (file) validateAndUpload(file)
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start w-full">
      {/* 1. Identité de l'entreprise — Pleine Largeur (12 colonnes, aucune troncature) */}
      <Card className="col-span-1 xl:col-span-12 w-full bg-card border-border shadow-sm">
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-border/50">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Building2 className="w-5 h-5 text-primary" />
              <CardTitle className="text-lg font-semibold">Identité de l'entreprise</CardTitle>
            </div>
            <CardDescription>
              Informations légales, coordonnées commerciales et logo officiel pour les devis et factures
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
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                </span>
                <span>🟢 Service d'envoi de courriels transactionnels actif</span>
              </>
            ) : (
              <>
                <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500" />
                <span>🟡 Service d'envoi de courriels transactionnels à configurer</span>
              </>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-8 pt-6">
          <div className="flex flex-col lg:flex-row gap-8 items-start">
            {/* Logo de l'entreprise */}
            <div className="space-y-3 w-full lg:w-64 shrink-0">
              <Label className="text-sm font-medium">Logo officiel de l'entreprise</Label>
              <div
                onClick={() => isAdmin && fileInputRef.current?.click()}
                onDragOver={onDragOver}
                onDragLeave={onDragLeave}
                onDrop={onDrop}
                className={cn(
                  "relative aspect-square rounded-2xl border-2 border-dashed transition-all flex flex-col items-center justify-center text-center p-4 overflow-hidden",
                  isAdmin ? "cursor-pointer" : "cursor-default",
                  isDragging ? "border-primary bg-primary/5 scale-[1.02]" : "border-border bg-secondary/30",
                  isAdmin && "hover:border-primary/50 hover:bg-secondary/50",
                  effectiveLogo && "border-solid border-primary/20 bg-white dark:bg-slate-950"
                )}
              >
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/png,image/jpeg,image/svg+xml"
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
                      <div className="absolute inset-0 bg-black/50 text-white rounded-xl opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1 text-xs backdrop-blur-xs font-medium">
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
                      <p className="text-[9px] text-muted-foreground/70">PNG, JPG, SVG (Max 2 Mo)</p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-[11px] text-muted-foreground px-1">
                <span>{formData.logo ? "Logo personnalisé" : "Logo par défaut"}</span>
                {effectiveLogo && (
                  <span className="font-mono text-[10px] text-primary/70">A4 Conforme</span>
                )}
              </div>

              {isAdmin && formData.logo && (
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, logo: "" }))}
                  className="text-xs text-destructive hover:underline flex items-center gap-1.5 cursor-pointer mt-1"
                >
                  <X className="w-3.5 h-3.5" /> Supprimer le logo
                </button>
              )}
            </div>

            {/* Formulaire complet en grille équilibrée 2/3 colonnes — Pleine largeur sans troncature */}
            <div className="flex-1 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 w-full">
              {/* Nom Commercial */}
              <div className="space-y-2 md:col-span-2 lg:col-span-2">
                <Label htmlFor="company-name" className={cn("text-xs font-medium", errors.companyName && "text-destructive")}>
                  Nom Commercial & Raison Sociale <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="company-name"
                  value={formData.companyName || ""}
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, companyName: e.target.value }))
                    setErrors((prev) => ({ ...prev, companyName: [] }))
                  }}
                  placeholder="Saisir le nom officiel de l'entreprise..."
                  className={cn("bg-secondary/50 border-border text-sm", errors.companyName && "border-destructive focus-visible:ring-destructive")}
                  disabled={!isAdmin}
                />
                {errors.companyName && <p className="text-[10px] text-destructive mt-1 font-medium">{errors.companyName[0]}</p>}
              </div>

              {/* Forme Juridique */}
              <div className="space-y-2">
                <Label htmlFor="legal-form" className={cn("text-xs font-medium", errors.legalForm && "text-destructive")}>
                  Forme juridique <span className="text-destructive">*</span>
                </Label>
                <Select
                  value={OHADA_LEGAL_FORMS.some((f) => f.value === formData.legalForm && f.value !== 'Autre') ? formData.legalForm : 'Autre'}
                  onValueChange={(val) => {
                    if (val === 'Autre') {
                      setIsCustomLegalForm(true)
                    } else {
                      setIsCustomLegalForm(false)
                      setFormData((prev) => ({ ...prev, legalForm: val }))
                      setErrors((prev) => ({ ...prev, legalForm: [] }))
                    }
                  }}
                  disabled={!isAdmin}
                >
                  <SelectTrigger id="legal-form" className={cn("bg-secondary/50 border-border text-xs", errors.legalForm && "border-destructive focus-visible:ring-destructive")}>
                    <SelectValue placeholder="Sélectionner la forme juridique..." />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {OHADA_LEGAL_FORMS.map((form) => (
                      <SelectItem key={form.value} value={form.value} className="text-xs">
                        {form.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {isCustomLegalForm && (
                  <Input
                    value={formData.legalForm || ""}
                    onChange={(e) => {
                      setFormData((prev) => ({ ...prev, legalForm: e.target.value }))
                      setErrors((prev) => ({ ...prev, legalForm: [] }))
                    }}
                    className={cn("bg-secondary/50 border-border mt-2 text-xs", errors.legalForm && "border-destructive focus-visible:ring-destructive")}
                    placeholder="Préciser la forme juridique..."
                    disabled={!isAdmin}
                  />
                )}
                {errors.legalForm && <p className="text-[10px] text-destructive mt-1 font-medium">{errors.legalForm[0]}</p>}
              </div>

              {/* Email commercial (spacieuse pleine largeur sans troncature) */}
              <div className="space-y-2">
                <Label htmlFor="company-email" className={cn("text-xs font-medium", errors.email && "text-destructive")}>
                  Email commercial officiel (affiché sur devis/factures)
                </Label>
                <Input
                  id="company-email"
                  type="email"
                  value={formData.email || ""}
                  placeholder="Saisir l'adresse email de contact..."
                  onChange={(e) => {
                    setFormData((prev) => ({ ...prev, email: e.target.value }))
                    setErrors((prev) => ({ ...prev, email: [] }))
                  }}
                  className={cn("bg-secondary/50 border-border text-sm", errors.email && "border-destructive focus-visible:ring-destructive")}
                  disabled={!isAdmin}
                />
                {errors.email && <p className="text-[10px] text-destructive mt-1 font-medium">{errors.email[0]}</p>}
              </div>

              {/* Téléphone */}
              <div className="space-y-2">
                <Label htmlFor="company-phone" className="text-xs font-medium">Téléphone professionnel</Label>
                <Input
                  id="company-phone"
                  value={formData.phone || ""}
                  placeholder="Saisir le numéro de téléphone..."
                  onChange={(e) => setFormData((prev) => ({ ...prev, phone: e.target.value }))}
                  className="bg-secondary/50 border-border text-sm"
                  disabled={!isAdmin}
                />
              </div>

              {/* NIF */}
              <div className="space-y-2">
                <Label htmlFor="company-nif" className="text-xs font-medium">NIF (Numéro d'Identification Fiscale)</Label>
                <Input
                  id="company-nif"
                  value={formData.nif || ""}
                  placeholder="Saisir le NIF..."
                  onChange={(e) => setFormData((prev) => ({ ...prev, nif: e.target.value }))}
                  className="bg-secondary/50 border-border text-sm"
                  disabled={!isAdmin}
                />
              </div>

              {/* RCCM */}
              <div className="space-y-2">
                <Label htmlFor="company-rccm" className="text-xs font-medium">RCCM (Registre du Commerce)</Label>
                <Input
                  id="company-rccm"
                  value={formData.rccm || ""}
                  placeholder="Saisir le numéro RCCM..."
                  onChange={(e) => setFormData((prev) => ({ ...prev, rccm: e.target.value }))}
                  className="bg-secondary/50 border-border text-sm"
                  disabled={!isAdmin}
                />
              </div>

              {/* Ville / Siège */}
              <div className="space-y-2">
                <Label className="text-xs font-medium">Ville / Siège social</Label>
                <Select
                  value={GABON_CITIES.find((c) => (formData.address || '').includes(c)) || ''}
                  onValueChange={(city) => {
                    if (!formData.address?.trim() || GABON_CITIES.some((c) => formData.address?.trim() === c)) {
                      setFormData((prev) => ({ ...prev, address: `${city}, Gabon` }))
                    } else if (!formData.address.includes(city)) {
                      setFormData((prev) => ({ ...prev, address: `${formData.address}, ${city}` }))
                    }
                  }}
                  disabled={!isAdmin}
                >
                  <SelectTrigger className="bg-secondary/50 border-border text-xs">
                    <SelectValue placeholder="Choisir la ville..." />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-border">
                    {GABON_CITIES.map((c) => (
                      <SelectItem key={c} value={c} className="text-xs">
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Adresse complète & Quartier (largeur confortable sans troncature) */}
              <div className="space-y-2 md:col-span-2 lg:col-span-1">
                <Label htmlFor="company-address" className="text-xs font-medium">Adresse complète & Quartier</Label>
                <Input
                  id="company-address"
                  value={formData.address || ""}
                  onChange={(e) => setFormData((prev) => ({ ...prev, address: e.target.value }))}
                  placeholder="Saisir l'adresse du siège..."
                  className="bg-secondary/50 border-border text-xs"
                  disabled={!isAdmin}
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
