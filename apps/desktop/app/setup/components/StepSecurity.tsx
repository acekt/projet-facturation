'use client';

import * as React from 'react';
import { Laptop } from 'lucide-react';
import { DetailsNote } from '@/components/features/common/DetailsDialog';
import { SessionTimeoutChoice } from '@/components/features/settings/SessionTimeoutChoice';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepSecurityProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepSecurity({ wizard }: StepSecurityProps) {
  const { sessionTimeout, setSessionTimeout } = wizard;

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <SessionTimeoutChoice value={sessionTimeout} onChange={setSessionTimeout} />
        <p className="text-sm text-pretty text-muted-foreground">
          {sessionTimeout === 0
            ? 'La session reste ouverte. Déconseillé sur un poste partagé.'
            : 'Passé ce temps sans activité, il faut se reconnecter pour continuer.'}
        </p>
      </div>
      <DetailsNote icon={Laptop}>
        Vos données sont enregistrées sur ce poste. Protégez aussi l&apos;ordinateur par un mot de passe&nbsp;: le fichier de
        données n&apos;est pas chiffré par l&apos;application.
      </DetailsNote>
    </div>
  );
}
