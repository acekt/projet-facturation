'use client';

import * as React from 'react';
import { Input } from '@workspace/ui/components/input';
import { Label } from '@workspace/ui/components/label';
import { Textarea } from '@workspace/ui/components/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@workspace/ui/components/select';
import { CheckCircle2 } from 'lucide-react';
import { TAX_REGIMES, PAYMENT_DELAYS } from '@/lib/constants/company';
import { useSetupWizard } from '../hooks/useSetupWizard';

interface StepBillingProps {
  wizard: ReturnType<typeof useSetupWizard>;
}

export function StepBilling({ wizard }: StepBillingProps) {
  const {
    companyCode,
    setCompanyCode,
    setIsCodeCustom,
    cleanCompanyCode,
    previewInvoiceNumber,
    previewQuoteNumber,
    previewCreditNoteNumber,
    taxRegime,
    handleSelectTaxRegime,
    tvaRate,
    setTvaRate,
    cssRate,
    setCssRate,
    tpsRate,
    setTpsRate,
    paymentDelay,
    setPaymentDelay,
    mentionsLegales,
    setMentionsLegales,
  } = wizard;

  return (
    <div className="space-y-4">
      <div className="bg-emerald-500/10 border border-emerald-500/20 rounded-xl p-3 flex items-start gap-2.5">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
        <span className="text-xs text-foreground/85 leading-relaxed font-medium">
          Ces taux sont préréglés par défaut (TVA 18 %, CSS 1 %, TPS 9,5 %). Vous pouvez les adapter selon votre activité.
        </span>
      </div>

      {/* Numérotation */}
      <div className="p-4 bg-secondary/40 rounded-xl border border-border space-y-3">
        <div className="flex items-center justify-between">
          <Label htmlFor="company-code" className="text-xs font-bold flex items-center gap-1.5 text-foreground">
            <span>Code Sigle de l'entreprise</span>
            <span className="text-destructive">*</span>
            <span className="text-[10px] text-muted-foreground font-normal">(Initiales intégrées aux pièces)</span>
          </Label>
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold bg-emerald-500/10 px-2 py-0.5 rounded-full border border-emerald-500/20">
            Format recommandé
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-center">
          <div className="space-y-1 sm:col-span-1">
            <Input
              id="company-code"
              type="text"
              value={companyCode}
              onChange={(e) => {
                setIsCodeCustom(true);
                setCompanyCode(e.target.value.toUpperCase());
              }}
              placeholder="Code trigramme"
              className="bg-card border-border font-mono uppercase font-bold text-sm tracking-wider text-primary text-center h-10"
              maxLength={6}
              required
            />
            <span className="text-[10px] text-muted-foreground block text-center">
              ex: GM
            </span>
          </div>

          <div className="sm:col-span-3 grid grid-cols-3 gap-2">
            <div className="p-2 rounded-lg bg-card/80 border border-border/70 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Facture</span>
                <span className="text-[9px] font-semibold text-emerald-600 dark:text-emerald-400 font-mono bg-emerald-500/10 px-1 rounded">FAC</span>
              </div>
              <div className="text-xs font-mono font-bold text-primary truncate" title={previewInvoiceNumber}>
                {previewInvoiceNumber}
              </div>
            </div>

            <div className="p-2 rounded-lg bg-card/80 border border-border/70 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Devis</span>
                <span className="text-[9px] font-semibold text-teal-600 dark:text-teal-400 font-mono bg-teal-500/10 px-1 rounded">DEV</span>
              </div>
              <div className="text-xs font-mono font-bold text-teal-700 dark:text-teal-300 truncate" title={previewQuoteNumber}>
                {previewQuoteNumber}
              </div>
            </div>

            <div className="p-2 rounded-lg bg-card/80 border border-border/70 space-y-1 shadow-2xs">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-bold text-foreground">Avoir</span>
                <span className="text-[9px] font-semibold text-amber-600 dark:text-amber-400 font-mono bg-amber-500/10 px-1 rounded">AVR</span>
              </div>
              <div className="text-xs font-mono font-bold text-amber-700 dark:text-amber-300 truncate" title={previewCreditNoteNumber}>
                {previewCreditNoteNumber}
              </div>
            </div>
          </div>
        </div>

        <p className="text-[10px] text-muted-foreground leading-normal">
          ℹ️ Format de numérotation : préfixe officiel + numéro séquentiel + trigramme (<span className="font-mono font-bold text-primary">{cleanCompanyCode}</span>) + millésime (ex: <span className="font-mono font-semibold">{previewInvoiceNumber}</span>).
        </p>
      </div>

      {/* Régime Fiscal & Taux légaux */}
      <div className="p-3.5 bg-secondary/40 rounded-xl border border-border space-y-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-bold text-foreground">Régime Fiscal par défaut</Label>
          <Select value={taxRegime} onValueChange={(val) => handleSelectTaxRegime(val)}>
            <SelectTrigger className="bg-card border-border text-xs h-10 w-full">
              <SelectValue placeholder="Choisir le régime fiscal..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {TAX_REGIMES.map((r) => (
                <SelectItem key={r.id} value={r.id} className="text-xs">
                  {r.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="grid grid-cols-3 gap-3 pt-1">
          <div className="space-y-1">
            <Label className="text-[11px] font-medium">TVA (%)</Label>
            <Input
              type="number"
              step="0.1"
              value={tvaRate}
              onChange={(e) => {
                setTvaRate(parseFloat(e.target.value) || 0);
                if (taxRegime !== 'custom') handleSelectTaxRegime('custom');
              }}
              className="bg-card border-border text-xs font-mono h-9"
            />
            <span className="text-[10px] text-muted-foreground">Standard 18%</span>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-medium">CSS (%)</Label>
            <Input
              type="number"
              step="0.1"
              value={cssRate}
              onChange={(e) => {
                setCssRate(parseFloat(e.target.value) || 0);
                if (taxRegime !== 'custom') handleSelectTaxRegime('custom');
              }}
              className="bg-card border-border text-xs font-mono h-9"
            />
            <span className="text-[10px] text-muted-foreground">Solidarité 1%</span>
          </div>
          <div className="space-y-1">
            <Label className="text-[11px] font-medium">TPS (%)</Label>
            <Input
              type="number"
              step="0.1"
              value={tpsRate}
              onChange={(e) => {
                setTpsRate(parseFloat(e.target.value) || 0);
                if (taxRegime !== 'custom') handleSelectTaxRegime('custom');
              }}
              className="bg-card border-border text-xs font-mono h-9"
            />
            <span className="text-[10px] text-muted-foreground">Prestations 9.5%</span>
          </div>
        </div>
      </div>

      {/* Délai et Conditions de règlement */}
      <div className="p-3.5 bg-secondary/40 rounded-xl border border-border space-y-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-bold text-foreground">Délai de règlement par défaut</Label>
          <Select value={paymentDelay} onValueChange={(val) => setPaymentDelay(val)}>
            <SelectTrigger className="bg-card border-border text-xs h-10 w-full">
              <SelectValue placeholder="Choisir le délai de règlement..." />
            </SelectTrigger>
            <SelectContent className="bg-card border-border">
              {PAYMENT_DELAYS.map((d) => (
                <SelectItem key={d} value={d} className="text-xs">
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mentions-legales" className="text-xs font-medium">Conditions & Mentions Légales en pied de page</Label>
          <Textarea
            id="mentions-legales"
            value={mentionsLegales}
            onChange={(e) => setMentionsLegales(e.target.value)}
            placeholder="Saisir les mentions légales et conditions de vente..."
            className="bg-card border-border min-h-[65px] text-xs"
          />
        </div>
      </div>
    </div>
  );
}
