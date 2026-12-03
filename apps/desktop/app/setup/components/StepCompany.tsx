'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Button } from '@workspace/ui/components/button';
import { Building2, ChevronRight } from 'lucide-react';
import { useSetupWizard } from '../hooks/useSetupWizard';
import { StepIdentity } from './StepIdentity';
import { StepBilling } from './StepBilling';
import { StepBank } from './StepBank';
import { StepSecurity } from './StepSecurity';

interface StepCompanyProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepCompany({ wizard }: StepCompanyProps) {
  const {
    companyTab,
    handleNextStep,
  } = wizard;

  return (
    <motion.form
      key="step-1"
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.2 }}
      onSubmit={handleNextStep}
      className="space-y-6"
    >
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-primary/10 text-primary rounded-xl flex items-center justify-center shrink-0 shadow-xs">
            <Building2 className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">
              Profil de votre Entreprise
            </h1>
            <p className="text-xs text-muted-foreground font-medium">
              Renseignez le nom de votre structure. Tout est modifiable plus tard dans les Paramètres.
            </p>
          </div>
        </div>
      </div>

      <div className="w-full">
        {companyTab === 'identity' && <StepIdentity wizard={wizard} />}
        {companyTab === 'billing' && <StepBilling wizard={wizard} />}
        {companyTab === 'bank' && <StepBank wizard={wizard} />}
        {companyTab === 'security' && <StepSecurity wizard={wizard} />}
      </div>

      <div className="sticky bottom-0 bg-background/95 backdrop-blur-sm pt-3 pb-2 border-t border-border/40 z-10">
        <Button
          type="submit"
          className="w-full bg-primary hover:bg-primary/90 text-primary-foreground font-bold text-sm h-11 rounded-xl shadow-md hover:shadow-lg transition-all cursor-pointer flex items-center justify-center gap-2"
        >
          <span>Continuer vers l'accès administrateur</span>
          <ChevronRight className="w-4 h-4" />
        </Button>
        <p className="text-center text-[11px] text-muted-foreground mt-1.5 font-medium">
          Étape 1/2 • Vos données restent enregistrées localement sur votre ordinateur
        </p>
      </div>
    </motion.form>
  );
}
