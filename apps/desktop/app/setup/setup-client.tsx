'use client';

import * as React from 'react';
import { AnimatePresence } from 'framer-motion';
import { Building2, Landmark, Percent, Shield, UserCheck } from 'lucide-react';
import { ThemeToggle } from '@/components/theme-toggle';
import { cn } from '@/lib/utils';
import { fieldTab, useSetupWizard, type CompanyTab } from './hooks/useSetupWizard';
import { SetupLeftPanel } from './components/SetupLeftPanel';
import { StepCompany } from './components/StepCompany';
import { StepAdmin } from './components/StepAdmin';

const STEPS = [
  { id: 1 as const, label: 'Entreprise', icon: Building2 },
  { id: 2 as const, label: 'Administrateur', icon: UserCheck },
];

const TABS: Array<{ id: CompanyTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'identity', label: 'Identité', icon: Building2 },
  { id: 'billing', label: 'Facturation', icon: Percent },
  { id: 'bank', label: 'Banque', icon: Landmark },
  { id: 'security', label: 'Sécurité', icon: Shield },
];

export default function SetupClient() {
  const wizard = useSetupWizard();
  const { step, setStep, loading, goToAdmin, companyTab, setCompanyTab, errors } = wizard;

  const tabHasError = (tab: CompanyTab) => Object.keys(errors).some((field) => fieldTab(field) === tab);

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-background text-foreground">
      <div className="w-full h-full flex flex-col md:flex-row">
        <SetupLeftPanel wizard={wizard} />

        <div className="flex-1 h-full min-h-0 min-w-0 flex flex-col overflow-hidden bg-background">
          <header className="shrink-0 z-20 pt-5 pb-3 border-b border-border px-6 sm:px-8 lg:px-10">
            <div className="max-w-xl mx-auto w-full space-y-3">
              <div className="flex items-center gap-2">
                <ol aria-label="Étapes de l'installation" className="grid grid-cols-2 gap-2 flex-1">
                  {STEPS.map(({ id, label, icon: Icon }) => (
                    <li key={id} className="contents">
                      <button
                        type="button"
                        aria-current={step === id ? 'step' : undefined}
                        disabled={loading}
                        onClick={() => (id === 1 ? setStep(1) : goToAdmin())}
                        className={cn(
                          'flex items-center gap-2 p-2.5 rounded-xl text-left text-sm font-medium border transition-colors cursor-pointer outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-default',
                          step === id
                            ? 'border-primary bg-primary/5 text-foreground'
                            : 'border-border bg-secondary/30 text-muted-foreground hover:bg-secondary/60'
                        )}
                      >
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">
                          {id}. {label}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
                <ThemeToggle />
              </div>

              {step === 1 && (
                <div role="group" aria-label="Informations de l'entreprise" className="grid grid-cols-4 bg-secondary p-1 rounded-xl">
                  {TABS.map(({ id, label, icon: Icon }) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={companyTab === id}
                      onClick={() => setCompanyTab(id)}
                      className={cn(
                        'relative flex items-center justify-center gap-1.5 py-1.5 px-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer min-w-0 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                        companyTab === id ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{label}</span>
                      {tabHasError(id) && (
                        <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-destructive">
                          <span className="sr-only">Erreur à corriger</span>
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>

          <main className="flex-1 min-h-0 overflow-y-auto scroll-pt-10 scroll-pb-32 px-6 sm:px-8 lg:px-10 pt-5">
            <div className="max-w-xl mx-auto w-full">
              <AnimatePresence mode="wait">
                {step === 1 ? (
                  <StepCompany key="step-1" wizard={wizard} />
                ) : (
                  <StepAdmin key="step-2" wizard={wizard} />
                )}
              </AnimatePresence>
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
