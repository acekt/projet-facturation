'use client';

import * as React from 'react';
import { AnimatePresence } from 'framer-motion';
import {
  Building2,
  UserCheck,
  CheckCircle2,
  Percent,
  Landmark,
  Shield,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSetupWizard } from './hooks/useSetupWizard';
import { SetupLeftPanel } from './components/SetupLeftPanel';
import { StepCompany } from './components/StepCompany';
import { StepAdmin } from './components/StepAdmin';

export default function SetupClient() {
  const wizard = useSetupWizard();
  const {
    step,
    setStep,
    companyName,
    globalProgress,
    companyTab,
    setCompanyTab,
    identityProgress,
    bankProgress,
  } = wizard;

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-background text-foreground transition-colors duration-300">
      <div className="w-full h-full flex flex-col md:flex-row">
        {/* Colonne Gauche : Dotation, Progression & Confiance */}
        <SetupLeftPanel wizard={wizard} />

        {/* Colonne Droite : Formulaire d'onboarding avec Header & Footer fixes et Scroll isolé */}
        <div className="flex-1 h-full min-h-0 flex flex-col overflow-hidden bg-background">
          {/* Header d'étapes supérieur FIXE EN HAUT (Zéro coupure au scroll) */}
          <header className="shrink-0 z-20 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xs pt-5 pb-3 border-b border-slate-100 dark:border-slate-800 px-6 sm:px-8 lg:px-10">
            <div className="max-w-xl mx-auto w-full space-y-2.5">
              {/* Header d'étapes ergonomique */}
              <div className="flex items-center justify-between text-xs font-bold text-muted-foreground">
                <div className="flex items-center gap-2">
                  <span className="flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[11px] font-extrabold">
                    {step}
                  </span>
                  <span className="text-foreground uppercase tracking-wider text-[11px]">
                    {step === 1 ? 'Étape 1 : Votre Entreprise' : 'Étape 2 : Administrateur'}
                  </span>
                </div>
                <span className="font-mono text-[11px] text-primary">{globalProgress}% complété</span>
              </div>

              {/* Barre de progression globale */}
              <div className="w-full h-1.5 bg-secondary rounded-full overflow-hidden shadow-inner">
                <div
                  className="h-full bg-gradient-to-r from-primary to-emerald-500 rounded-full transition-all duration-500 ease-out"
                  style={{ width: `${globalProgress}%` }}
                />
              </div>

              {/* Indicateurs de jalons */}
              <div className="grid grid-cols-2 gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className={cn(
                    'flex items-center gap-2 p-2 rounded-xl text-left border transition-all cursor-pointer',
                    step === 1
                      ? 'border-primary bg-primary/5 shadow-xs'
                      : 'border-border/60 bg-secondary/30 hover:bg-secondary/60 opacity-80'
                  )}
                >
                  <div
                    className={cn(
                      'w-6 h-6 rounded-lg flex items-center justify-center shrink-0 font-bold text-xs',
                      step === 1 ? 'bg-primary text-primary-foreground' : 'bg-emerald-500/20 text-emerald-600'
                    )}
                  >
                    {step === 2 ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Building2 className="w-3.5 h-3.5" />}
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold block truncate text-foreground leading-tight">
                      1. Entreprise
                    </span>
                    <span className="text-[9px] text-muted-foreground truncate block">
                      {companyName.trim() || 'Identité & Taux'}
                    </span>
                  </div>
                </button>

                <div
                  className={cn(
                    'flex items-center gap-2 p-2 rounded-xl text-left border transition-all',
                    step === 2
                      ? 'border-primary bg-primary/5 shadow-xs'
                      : 'border-border/60 bg-secondary/30 opacity-60'
                  )}
                >
                  <div
                    className={cn(
                      'w-6 h-6 rounded-lg flex items-center justify-center shrink-0 font-bold text-xs',
                      step === 2 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'
                    )}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[11px] font-bold block truncate text-foreground leading-tight">
                      2. Accès Maître
                    </span>
                    <span className="text-[9px] text-muted-foreground truncate block">Compte Administrateur</span>
                  </div>
                </div>
              </div>

              {/* Barre de sous-onglets Identité | Facturation | Banque | Sécurité quand step === 1 */}
              {step === 1 && (
                <div className="grid grid-cols-4 bg-secondary/80 p-1 rounded-xl text-xs font-semibold pt-1">
                  <button
                    type="button"
                    onClick={() => setCompanyTab('identity')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-1 px-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      companyTab === 'identity'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>Identité</span>
                    <span
                      className={cn(
                        'w-2 h-2 rounded-full shrink-0 transition-colors',
                        identityProgress >= 60 ? 'bg-emerald-500' : 'bg-amber-500'
                      )}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => setCompanyTab('billing')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-1 px-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      companyTab === 'billing'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Percent className="w-3.5 h-3.5" />
                    <span>Facturation</span>
                    <span className="text-[9px] font-semibold px-1 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
                      100%
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCompanyTab('bank')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-1 px-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      companyTab === 'bank'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Landmark className="w-3.5 h-3.5" />
                    <span>Banque</span>
                    <span className="text-[9px] font-normal text-muted-foreground">
                      {bankProgress > 0 ? 'Prêt' : 'Opt.'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCompanyTab('security')}
                    className={cn(
                      'flex items-center justify-center gap-1.5 py-1 px-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
                      companyTab === 'security'
                        ? 'bg-background text-foreground shadow-xs'
                        : 'text-muted-foreground hover:text-foreground'
                    )}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Sécurité</span>
                    <span className="text-[9px] font-normal text-muted-foreground">Auto</span>
                  </button>
                </div>
              )}
            </div>
          </header>

          {/* Corps défilant du formulaire */}
          <main className="flex-1 min-h-0 overflow-y-auto px-6 sm:px-8 lg:px-10 py-5">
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

          {/* Footer fixe en bas */}
          <footer className="shrink-0 z-20 bg-background/95 backdrop-blur-xs px-6 sm:px-8 lg:px-10 py-2.5 border-t border-border/40 text-center text-[10px] text-muted-foreground font-medium">
            Facturier v1.0 • Solution de gestion commerciale et de facturation
          </footer>
        </div>
      </div>
    </div>
  );
}
