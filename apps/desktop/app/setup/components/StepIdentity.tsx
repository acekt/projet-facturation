'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@workspace/ui/components/select';
import { FieldRow } from '@/components/features/common/FieldRow';
import { LogoPicker } from '@/components/features/settings/LogoPicker';
import { OHADA_LEGAL_FORMS, GABON_CITIES } from '@/lib/constants/company';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepIdentityProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

/** Mêmes champs et même ordre que « Entreprise » dans les paramètres. */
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
    customLegalFormValue,
    setCustomLegalFormValue,
    errors,
    clearError,
  } = wizard;

  return (
    <div className="space-y-6">
      <p className="text-pretty text-muted-foreground">
        Seul le nom de l&apos;entreprise est obligatoire. Le reste peut se compléter plus tard dans les paramètres.
      </p>

      <LogoPicker logo={logo} error={errors.logo} onChange={(next) => setLogo(next || null)} />

      <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
        <FieldRow
          id="company-name"
          label="Nom commercial et raison sociale"
          required
          error={errors.companyName}
          hint="Imprimé en tête de vos devis et factures."
          className="col-span-full"
        >
          {(aria) => (
            <Input
              {...aria}
              value={companyName}
              onChange={(e) => handleCompanyNameChange(e.target.value)}
              placeholder="Nom officiel de l'entreprise"
              maxLength={255}
              autoFocus
            />
          )}
        </FieldRow>

        <FieldRow id="legal-form" label="Forme juridique" required error={errors.legalForm} className="col-span-full">
          {(aria) => (
            <>
              <Select value={isCustomLegalForm ? 'Autre' : legalForm} onValueChange={handleSelectLegalForm}>
                <SelectTrigger {...(isCustomLegalForm ? { 'aria-label': 'Forme juridique' } : aria)} className="w-full min-w-0">
                  <SelectValue placeholder="Choisir la forme juridique" />
                </SelectTrigger>
                <SelectContent>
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
                  autoFocus
                />
              )}
            </>
          )}
        </FieldRow>

        <FieldRow id="company-address" label="Adresse complète" optional error={errors.address} className="col-span-full">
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
            />
          )}
        </FieldRow>

        <FieldRow id="company-city" label="Ville du siège">
          {(aria) => (
            <Select value={city} onValueChange={handleSelectCity}>
              <SelectTrigger {...aria} className="w-full min-w-0">
                <SelectValue placeholder="Choisir la ville" />
              </SelectTrigger>
              <SelectContent>
                {GABON_CITIES.map((c) => (
                  <SelectItem key={c} value={c}>
                    {c}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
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
            />
          )}
        </FieldRow>

        <FieldRow id="company-email" label="E-mail de l'entreprise" optional error={errors.companyEmail} className="col-span-full">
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
            />
          )}
        </FieldRow>

        <FieldRow id="company-nif" label="NIF" optional error={errors.nif} hint="Identifiant fiscal">
          {(aria) => (
            <Input
              {...aria}
              value={nif}
              onChange={(e) => {
                setNif(e.target.value);
                clearError('nif');
              }}
              maxLength={255}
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
            />
          )}
        </FieldRow>
      </div>
    </div>
  );
}
