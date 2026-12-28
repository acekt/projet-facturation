'use client';

import * as React from 'react';
import Image from 'next/image';
import { Check, Circle, HardDrive } from 'lucide-react';
import { previewDocumentNumber } from '@/components/features/settings/NumberingPreview';
import { computeTotals } from '@/lib/math-logic';
import { formatCurrency, formatDate, getLocalTodayIso } from '@/lib/utils';
import { defaultTaxFlags, editorTaxRates } from '@/lib/utils/document-draft';
import { defaultDueDate, writePaymentDelay } from '@/lib/utils/payment-terms';
import { documentTaxLines } from '@/lib/utils/tax-rate';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface SetupLeftPanelProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

const SAMPLE_HT = 500_000;

export function SetupLeftPanel({ wizard }: SetupLeftPanelProps) {
  const {
    step,
    companyName,
    legalForm,
    nif,
    address,
    logo,
    companyCode,
    computedInvoicePrefix,
    tvaRate,
    cssRate,
    tpsRate,
    paymentDelay,
    bankName,
    accountNumber,
    iban,
    name,
    username,
    email,
  } = wizard;

  // Même calcul que les vraies factures : l'aperçu annonçait 595 000 FCFA au lieu de 595 900 (TVA calculée sans la CSS).
  const rates = { tvaRate, cssRate, tpsRate };
  const flags = defaultTaxFlags(rates);
  const totals = computeTotals([{ quantity: 1, unitPrice: SAMPLE_HT }], 0, editorTaxRates(rates), {
    applyCss: flags.css,
    applyTps: flags.tps,
    applyTva: flags.tva,
  });
  const today = getLocalTodayIso();
  const dueDate = defaultDueDate(today, writePaymentDelay('', paymentDelay));

  const checklist = [
    { label: "Nom de l'entreprise", done: Boolean(companyName.trim()), pending: 'à saisir' },
    { label: 'Taxes et numérotation', done: Boolean(companyCode.trim()), pending: 'code à saisir' },
    { label: 'Banque', done: Boolean(bankName.trim() && (accountNumber.trim() || iban.trim())), pending: 'facultatif' },
    { label: 'Compte administrateur', done: Boolean(step === 2 && name.trim() && email.trim()), pending: 'étape 2' },
  ];

  const initials = name.trim().split(/\s+/).filter(Boolean).map((part) => part[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="hidden md:flex flex-col relative w-[44%] lg:w-[40%] xl:w-[38%] h-full bg-primary overflow-y-auto p-6 lg:p-8 justify-between gap-6 text-primary-foreground">
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <div className="relative w-10 h-10 bg-white rounded-lg shadow-md overflow-hidden shrink-0">
            <Image src="/logo.png" alt="" fill className="object-contain p-1" />
          </div>
          <div>
            <p className="font-bold text-lg leading-tight">Facturier</p>
            <p className="text-sm text-primary-foreground/80">Installation de votre espace</p>
          </div>
        </div>

        <ul aria-label="Avancement" className="space-y-2 text-sm">
          {checklist.map((item) => (
            <li key={item.label} className="flex items-center gap-2">
              {item.done ? <Check className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 shrink-0 opacity-60" />}
              <span className={item.done ? 'font-medium' : 'text-primary-foreground/80'}>
                {item.label}
                {item.done ? <span className="sr-only"> : rempli</span> : ` : ${item.pending}`}
              </span>
            </li>
          ))}
        </ul>

        {step === 1 ? (
          <div className="space-y-2">
            <p className="text-sm font-medium">Aperçu d&apos;une facture</p>
            <div className="bg-white text-slate-900 rounded-xl p-4 shadow-lg space-y-3 text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-3">
                <div className="flex items-start gap-3 min-w-0">
                  <img src={logo || '/logo.png'} alt="Logo Entreprise" className="w-11 h-11 object-contain shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold truncate">{companyName.trim() || 'Votre entreprise'}</p>
                    <p className="text-slate-600 truncate">
                      {[legalForm.trim(), nif.trim() && `NIF ${nif.trim()}`].filter(Boolean).join(' · ')}
                    </p>
                    {address.trim() && <p className="text-slate-600 truncate">{address.trim()}</p>}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="font-mono font-semibold">{previewDocumentNumber(computedInvoicePrefix, companyCode)}</p>
                  <p className="text-slate-600">{formatDate(today)}</p>
                </div>
              </div>

              <dl className="space-y-1.5 tabular-nums">
                <div className="flex justify-between gap-3">
                  <dt>Exemple de prestation</dt>
                  <dd>{formatCurrency(SAMPLE_HT)}</dd>
                </div>
                {documentTaxLines(totals, rates).map((tax) => (
                  <div key={tax.key} className="flex justify-between gap-3 text-slate-600">
                    <dt>{tax.label}</dt>
                    <dd>{formatCurrency(tax.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between gap-3 pt-2 border-t border-slate-200 text-sm font-semibold">
                  <dt>Total à payer</dt>
                  <dd>{formatCurrency(totals.total)}</dd>
                </div>
              </dl>

              <p className="text-slate-600">
                Échéance : {formatDate(dueDate)}
                {bankName.trim() ? ` · ${bankName.trim()}` : ''}
              </p>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-3 rounded-xl bg-primary-foreground/10 border border-primary-foreground/20 p-4">
            <div aria-hidden="true" className="w-11 h-11 rounded-full bg-white text-primary font-semibold flex items-center justify-center shrink-0">
              {initials || 'AD'}
            </div>
            <div className="min-w-0 text-sm">
              <p className="font-semibold truncate">{name.trim() || 'Votre nom'}</p>
              <p className="text-primary-foreground/80 truncate">{email.trim() || 'Votre e-mail'}</p>
              <p className="text-primary-foreground/80 truncate">
                {username.trim() ? `Identifiant : ${username.trim()} · ` : ''}Administrateur
              </p>
            </div>
          </div>
        )}
      </div>

      <p className="flex items-start gap-2 text-sm text-primary-foreground/80">
        <HardDrive className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
        Vos données sont enregistrées sur cet ordinateur. Internet n&apos;est pas nécessaire pour travailler.
      </p>
    </div>
  );
}
