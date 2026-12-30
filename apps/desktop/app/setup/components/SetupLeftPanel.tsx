'use client';

import * as React from 'react';
import { Check, UserRound } from 'lucide-react';
import { BrandLogo } from '@workspace/ui/components/brand-logo';
import { initialsOf } from '@workspace/ui/components/icon-tile';
import { DocumentSheet } from '@/components/features/common/DocumentPreview';
import { previewDocumentNumber } from '@/components/features/settings/NumberingPreview';
import type { Settings } from '@/lib/store';
import { getLocalTodayIso } from '@/lib/utils';
import { isValidEmail } from '@/lib/utils/contact';
import { isPasswordAccepted } from '@/lib/utils/password';
import { buildSampleInvoice } from '@/lib/utils/sample-document';
import { companyDraft, useSetupWizard } from '../hooks/useSetupWizard';

type Wizard = ReturnType<typeof useSetupWizard>;

/** À gauche du formulaire, ce qu'il construit : la vraie feuille d'une facture, puis le badge de la personne. */
export function SetupLeftPanel({ wizard }: { wizard: Wizard }) {
  return (
    <>
      <BrandLogo className="gap-3.5 text-[32px]" markClassName="size-[46px]" seal="#14308f" />
      <p className="mt-[clamp(18px,5vh,56px)] text-[clamp(34px,3.4vw,58px)] leading-[1.05] font-bold tracking-[-0.04em] text-balance">
        Préparez votre espace
      </p>
      <p className="mt-3 max-w-[27em] text-lg text-pretty text-[#dce6ff]">
        {wizard.step === 1
          ? 'Vos factures prennent forme pendant la saisie. Tout reste enregistré sur cet ordinateur.'
          : 'Vous ouvrirez Facturier avec cet identifiant. Tout reste enregistré sur cet ordinateur.'}
      </p>
      {wizard.step === 1 ? <SamplePaper wizard={wizard} /> : <AccessBadge wizard={wizard} />}
    </>
  );
}

/** Même feuille et mêmes calculs qu'une facture émise. Le bas dépasse de la fenêtre : l'en-tête et les totaux se voient. */
function SamplePaper({ wizard }: { wizard: Wizard }) {
  // La feuille se redessine après la frappe : elle ne ralentit pas la saisie.
  const shown = React.useDeferredValue(wizard);
  const { settings, sample } = React.useMemo(() => {
    const company = companyDraft(shown);
    const settings = {
      id: 1,
      ...company,
      companyName: company.companyName || 'Votre entreprise',
      phone: company.companyPhone,
      email: company.companyEmail,
    } as Settings;
    const number = previewDocumentNumber(company.invoicePrefix, company.companyCode);
    return { settings, sample: buildSampleInvoice(settings, number, getLocalTodayIso()) };
  }, [shown]);

  return (
    <DocumentSheet
      data={sample}
      type="facture"
      settings={settings}
      className="mt-7 animate-in [--feuille:.46] duration-900 ease-out fade-in-0 slide-in-from-bottom-10 motion-reduce:animate-none min-[80rem]:[--feuille:.66] min-[90rem]:[--feuille:.78] min-[110rem]:ml-14 min-[110rem]:[--feuille:.92]"
    />
  );
}

/** Le compte en cours de création, aux couleurs du badge de la rubrique Utilisateurs. Le formulaire dit déjà tout cela. */
function AccessBadge({ wizard }: { wizard: Wizard }) {
  const { companyName, name, username, email, password } = wizard;
  const isReady = Boolean(name.trim() && username.trim()) && isValidEmail(email) && isPasswordAccepted(password);
  const rows = [
    ['Identifiant', username.trim()],
    ['E-mail', email.trim()],
  ];
  return (
    <div
      aria-hidden="true"
      className="relative mt-20 ml-2 w-[clamp(290px,27vw,420px)] origin-top -rotate-3 animate-in duration-700 ease-out fade-in-0 slide-in-from-top-8 spin-in-[4deg] motion-reduce:animate-none min-[80rem]:ml-12 min-[110rem]:ml-32 [@media(max-height:779px)]:mt-14 [@media(max-height:779px)]:scale-[.84]"
    >
      <span className="absolute -top-10 left-1/2 z-10 h-[66px] w-[38px] -translate-x-1/2 rounded-[10px] bg-linear-to-b from-[#eef2fb] to-[#8b9cc4] shadow-[inset_0_2px_0_rgba(255,255,255,.8),0_10px_14px_-6px_rgba(3,10,40,.6)]" />
      <div className="overflow-hidden rounded-[30px] bg-white text-[#0b1a42] shadow-[0_2px_4px_rgba(3,10,40,.25),0_44px_60px_-20px_rgba(3,10,40,.85)]">
        <div className="relative h-[154px] bg-[linear-gradient(165deg,#3a70ff,#1246e0)] px-8 pt-[54px] text-center text-white">
          <span className="absolute top-5 left-1/2 h-3 w-[74px] -translate-x-1/2 rounded-full bg-[#081c6c]" />
          <p className="truncate text-lg font-bold">{companyName.trim() || 'Votre entreprise'}</p>
        </div>
        <div className="px-8 pb-8 text-center">
          <span className="relative mx-auto -mt-[50px] flex size-[104px] items-center justify-center rounded-full bg-[#e6edff] text-[38px] font-bold text-[#1450f5] ring-[7px] ring-white">
            {name.trim() ? initialsOf(name) : <UserRound className="size-12" />}
          </span>
          <p className="truncate pt-4 text-2xl font-bold tracking-[-0.02em]">{name.trim() || 'Votre nom'}</p>
          <p className="pt-2.5">
            <span className="inline-flex rounded-full bg-[#dce7ff] px-3 py-1 text-sm font-semibold text-[#103fc6]">Administrateur</span>
          </p>
          <dl className="mt-5 divide-y divide-[#e1e8f8] text-sm">
            {rows.map(([label, value]) => (
              <div key={label} className="flex min-h-11 items-center justify-between gap-5 py-2.5">
                <dt className="shrink-0 text-[#55648f]">{label}</dt>
                <dd className="min-w-0 truncate font-semibold">
                  {value || <span className="block h-2.5 w-24 rounded-full bg-[#e1e8f8]" />}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
      {isReady && (
        <span className="absolute -right-9 -bottom-12 flex size-[84px] animate-in items-center justify-center rounded-full bg-[radial-gradient(circle_at_34%_26%,#5ff0de,#12c2b0_52%,#0a9384)] text-white shadow-[inset_0_-6px_12px_rgba(4,70,62,.45),inset_0_3px_4px_rgba(255,255,255,.6),0_22px_26px_-10px_rgba(3,10,40,.75)] duration-300 ease-out zoom-in-50 fade-in-0 motion-reduce:animate-none">
          <Check className="size-11" strokeWidth={3.6} />
        </span>
      )}
    </div>
  );
}
