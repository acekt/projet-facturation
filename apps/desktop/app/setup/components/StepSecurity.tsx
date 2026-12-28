'use client';

import * as React from 'react';
import { SessionTimeoutChoice } from '@/components/features/settings/SessionTimeoutChoice';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepSecurityProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepSecurity({ wizard }: StepSecurityProps) {
  const { sessionTimeout, setSessionTimeout } = wizard;

  return (
    <div className="space-y-5">
      <SessionTimeoutChoice value={sessionTimeout} onChange={setSessionTimeout} />
      <p className="text-sm text-muted-foreground">
        {sessionTimeout === 0
          ? "La session ne se ferme jamais toute seule. Déconseillé sur un poste partagé."
          : 'Passé ce temps sans activité, il faut se reconnecter pour continuer.'}
      </p>
      <p className="text-sm text-muted-foreground">
        Vos données sont enregistrées sur ce poste. Protégez aussi l&apos;ordinateur par un mot de passe : le fichier de
        données n&apos;est pas chiffré par l&apos;application.
      </p>
    </div>
  );
}
