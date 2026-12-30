'use client';

import * as React from 'react';
import { AuthScene } from '@workspace/ui/components/auth-scene';
import { BrandMark } from '@workspace/ui/components/brand-logo';
import { StepBubble } from '@/components/features/common/StepBubble';
import { ThemeToggle } from '@/components/theme-toggle';
import { useWindowControls } from '@/lib/hooks/useWindowControls';
import { cn } from '@/lib/utils';
import { useSetupWizard } from './hooks/useSetupWizard';
import { SetupLeftPanel } from './components/SetupLeftPanel';
import { StepCompany } from './components/StepCompany';
import { StepAdmin } from './components/StepAdmin';

const STEPS = [
  { id: 1 as const, label: 'Entreprise' },
  { id: 2 as const, label: 'Administrateur' },
];

export default function SetupClient() {
  const wizard = useSetupWizard();
  const { step, setStep, loading, goToAdmin } = wizard;
  useWindowControls('light');

  return (
    <AuthScene
      aside={<SetupLeftPanel wizard={wizard} />}
      className="max-w-160 overflow-clip [--marge:clamp(20px,3.4vw,44px)] min-[59.5rem]:w-150"
    >
      <header className="flex shrink-0 items-center gap-4 px-(--marge) pt-5">
        <BrandMark className="size-9 min-[59.5rem]:hidden" seal="var(--card)" />
        <ol aria-label="Étapes de l'installation" className="-ml-1.5 flex min-w-0 items-center gap-1">
          {STEPS.map(({ id, label }) => {
            const isCurrent = step === id;
            const isDone = step > id;
            return (
              <li key={id} className="flex items-center gap-1">
                {id > 1 && <span aria-hidden="true" className={cn('h-0.5 w-6 rounded-full', step >= id ? 'bg-turquoise' : 'bg-border')} />}
                <button
                  type="button"
                  aria-current={isCurrent ? 'step' : undefined}
                  disabled={loading}
                  onClick={() => (id === 1 ? setStep(1) : goToAdmin())}
                  className={cn(
                    'flex h-(--commande) items-center gap-2.5 rounded-full pr-3.5 pl-1.5 text-sm transition-colors enabled:cursor-pointer focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring',
                    isCurrent ? 'font-semibold text-foreground' : 'font-medium text-muted-foreground enabled:hover:text-foreground'
                  )}
                >
                  <StepBubble number={id} state={isDone ? 'done' : isCurrent ? 'current' : 'next'} />
                  {label}
                  {isDone && <span className="sr-only">, terminé</span>}
                </button>
              </li>
            );
          })}
        </ol>
        <div className="ml-auto">
          <ThemeToggle />
        </div>
      </header>
      {step === 1 ? <StepCompany wizard={wizard} /> : <StepAdmin wizard={wizard} />}
    </AuthScene>
  );
}
