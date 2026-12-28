'use client';

import * as React from 'react';
import { motion } from 'framer-motion';
import { Button } from '@workspace/ui/components/button';
import { ChevronRight } from 'lucide-react';
import { focusFirstInvalid } from '@/components/features/common/FieldRow';
import { useSetupWizard } from '../hooks/useSetupWizard';
import { StepIdentity } from './StepIdentity';
import { StepBilling } from './StepBilling';
import { StepBank } from './StepBank';
import { StepSecurity } from './StepSecurity';

interface StepCompanyProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepCompany({ wizard }: StepCompanyProps) {
  const { companyTab, handleNextStep, errorCount } = wizard;
  const formRef = React.useRef<HTMLFormElement>(null);

  React.useEffect(() => {
    if (errorCount > 0) focusFirstInvalid(formRef.current);
  }, [errorCount]);

  return (
    <motion.form
      ref={formRef}
      key="step-1"
      initial={{ opacity: 0, x: -12 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 12 }}
      transition={{ duration: 0.2 }}
      onSubmit={handleNextStep}
      noValidate
      className="space-y-6"
    >
      <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-foreground">Votre entreprise</h1>

      <div className="w-full">
        {companyTab === 'identity' && <StepIdentity wizard={wizard} />}
        {companyTab === 'billing' && <StepBilling wizard={wizard} />}
        {companyTab === 'bank' && <StepBank wizard={wizard} />}
        {companyTab === 'security' && <StepSecurity wizard={wizard} />}
      </div>

      <div className="sticky bottom-0 bg-background pt-3 pb-5 border-t border-border/40 z-10">
        <Button type="submit" className="w-full h-11 font-semibold gap-2">
          <span>Continuer vers l&apos;accès administrateur</span>
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </motion.form>
  );
}
