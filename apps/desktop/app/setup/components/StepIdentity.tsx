'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import { Label } from '@workspace/ui/components/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { Upload, X } from 'lucide-react';
import { FieldRow } from '@/components/features/common/FieldRow';
import { OHADA_LEGAL_FORMS, GABON_CITIES } from '@/lib/constants/company';
import { LOGO_ACCEPT, LOGO_HINT } from '@/lib/utils/logo-file';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepIdentityProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

const FIELD_CLASS = 'bg-secondary/50 border-border';

export function StepIdentity({ wizard }: StepIdentityProps) {
  const {
    companyName,
    legalForm,
    isCustomLegalForm,
    setLegalForm,
    city,
    handleSelectCity,
    nif,
    setNif,
    rccm,
    setRccm,
    address,
    setAddress,
    companyPhone,
    setCompanyPhone,
    companyEmail,
    setCompanyEmail,
    logo,
    setLogo,
    handleCompanyNameChange,
    handleSelectLegalForm,
    handleLogoUpload,
    customLegalFormValue,
    setCustomLegalFormValue,
    errors,
    clearError,
  } = wizard;

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        Seul le nom de l&apos;entreprise est obligatoire. Les autres informations peuvent être complétées plus tard dans
        les paramètres.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-start">
        <div className="space-y-2">
          <Label className="text-muted-foreground">
            <span>Logo <span className="text-xs text-muted-foreground/70">(optionnel)</span></span>
          </Label>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleLogoUpload}
            accept={LOGO_ACCEPT}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[132px] w-full rounded-xl border-2 border-dashed border-border hover:border-primary/50 transition-colors flex flex-col items-center justify-center gap-2 p-3 text-center cursor-pointer bg-secondary/30 hover:bg-secondary/50 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          >
            {logo ? (
              <>
                <img src={logo} alt="Logo choisi" className="max-h-16 max-w-full object-contain" />
                <span className="text-xs font-medium text-primary">Remplacer le logo</span>
              </>
            ) : (
              <>
                <Upload className="w-5 h-5 text-primary" />
                <span className="text-xs font-medium text-foreground">Choisir un logo</span>
                <span className="text-xs text-muted-foreground">{LOGO_HINT}</span>
              </>
            )}
          </button>
          {logo && (
            <button
              type="button"
              onClick={() => setLogo(null)}
              className="text-xs text-destructive hover:underline inline-flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" /> Supprimer le logo
            </button>
          )}
        </div>

        <div className="sm:col-span-2 space-y-4">
          <FieldRow id="company-name" label="Nom commercial et raison sociale" required error={errors.companyName} hint="Imprimé en tête de vos devis et factures">
            {(aria) => (
              <Input
                {...aria}
                value={companyName}
                onChange={(e) => handleCompanyNameChange(e.target.value)}
                placeholder="Nom officiel de l'entreprise"
                maxLength={255}
                className={FIELD_CLASS}
                autoFocus
              />
            )}
          </FieldRow>

          <FieldRow id="legal-form" label="Forme juridique" required error={errors.legalForm}>
            {(aria) => (
              <>
                <Select value={isCustomLegalForm ? 'Autre' : legalForm} onValueChange={handleSelectLegalForm}>
                  <SelectTrigger {...(isCustomLegalForm ? { 'aria-label': 'Forme juridique' } : aria)} className={`w-full min-w-0 ${FIELD_CLASS}`}>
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
                    value={customLegalFormValue}
                    onChange={(e) => {
                      setCustomLegalFormValue(e.target.value);
                      setLegalForm(e.target.value);
                      clearError('legalForm');
                    }}
                    placeholder="Préciser la forme juridique"
                    maxLength={255}
                    className={FIELD_CLASS}
                    autoFocus
                  />
                )}
              </>
            )}
          </FieldRow>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-border/40">
        <FieldRow id="company-nif" label="NIF" optional error={errors.nif} hint="Numéro d'identification fiscale">
          {(aria) => (
            <Input
              {...aria}
              value={nif}
              onChange={(e) => {
                setNif(e.target.value);
                clearError('nif');
              }}
              maxLength={255}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>
        <FieldRow id="company-rccm" label="RCCM" optional error={errors.rccm} hint="Registre du commerce">
          {(aria) => (
            <Input
              {...aria}
              value={rccm}
              onChange={(e) => {
                setRccm(e.target.value);
                clearError('rccm');
              }}
              maxLength={255}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>

        <FieldRow id="company-city" label="Ville du siège">
          {(aria) => (
            <Select value={city} onValueChange={handleSelectCity}>
              <SelectTrigger {...aria} className={`w-full min-w-0 ${FIELD_CLASS}`}>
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
        <FieldRow id="company-address" label="Adresse complète" optional error={errors.address}>
          {(aria) => (
            <Input
              {...aria}
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                clearError('address');
              }}
              placeholder="Quartier, rue, ville"
              maxLength={1000}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>

        <FieldRow id="company-phone" label="Téléphone" optional error={errors.companyPhone}>
          {(aria) => (
            <Input
              {...aria}
              type="tel"
              value={companyPhone}
              onChange={(e) => {
                setCompanyPhone(e.target.value);
                clearError('companyPhone');
              }}
              maxLength={255}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>
        <FieldRow id="company-email" label="E-mail de l'entreprise" optional error={errors.companyEmail}>
          {(aria) => (
            <Input
              {...aria}
              type="email"
              value={companyEmail}
              onChange={(e) => {
                setCompanyEmail(e.target.value);
                clearError('companyEmail');
              }}
              maxLength={255}
              className={FIELD_CLASS}
            />
          )}
        </FieldRow>
      </div>
    </div>
  );
}
