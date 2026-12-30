'use client';

import * as React from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@workspace/ui/components/button';
import { SegmentedControl } from '@/components/features/common/SegmentedControl';
import { fieldTab, useSetupWizard, type CompanyTab } from '../hooks/useSetupWizard';
import { StepFrame } from './StepFrame';
import { StepIdentity } from './StepIdentity';
import { StepModel } from './StepModel';
import { StepBilling } from './StepBilling';
import { StepBank } from './StepBank';
import { StepSecurity } from './StepSecurity';

const TABS: ReadonlyArray<{ id: CompanyTab; label: string }> = [
  { id: 'identity', label: 'Identité' },
  { id: 'model', label: 'Modèle' },
  { id: 'billing', label: 'Facturation' },
  { id: 'bank', label: 'Banque' },
  { id: 'security', label: 'Sécurité' },
];

export function StepCompany({ wizard }: { wizard: ReturnType<typeof useSetupWizard> }) {
  const { companyTab, setCompanyTab, handleNextStep, errorCount, errors } = wizard;
  const tabHasError = (tab: CompanyTab) => Object.keys(errors).some((field) => fieldTab(field) === tab);

  return (
    <StepFrame
      title="Votre entreprise"
      view={companyTab}
      errorCount={errorCount}
      onSubmit={handleNextStep}
      nav={
        <SegmentedControl
          label="Informations de l'entreprise"
          className="*:flex-auto"
          value={companyTab}
          onChange={setCompanyTab}
          options={TABS.map(({ id, label }) => ({
            value: id,
            label: (
              <>
                {label}
                {tabHasError(id) && (
                  <span className="size-2 shrink-0 rounded-full bg-destructive">
                    <span className="sr-only">Erreur à corriger</span>
                  </span>
                )}
              </>
            ),
          }))}
        />
      }
      foot={
        <Button type="submit" size="lg" className="w-full">
          Continuer vers l&apos;accès administrateur
          <ArrowRight className="size-5" />
        </Button>
      }
    >
      {companyTab === 'identity' && <StepIdentity wizard={wizard} />}
      {companyTab === 'model' && <StepModel wizard={wizard} />}
      {companyTab === 'billing' && <StepBilling wizard={wizard} />}
      {companyTab === 'bank' && <StepBank wizard={wizard} />}
      {companyTab === 'security' && <StepSecurity wizard={wizard} />}
    </StepFrame>
  );
}
