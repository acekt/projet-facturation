"use client";

import * as React from "react";
import { Receipt } from "lucide-react";
import { useStore } from "@/lib/store";
import { formatCurrency } from "@/lib/utils";
import { documentDiscount, documentNetHT, documentTaxLines } from "@/lib/utils/tax-rate";

interface DocumentTaxBreakdownProps {
  subtotal: number;
  discount?: number | null;
  taxBase?: number | null;
  cssAmount?: number | null;
  tpsAmount?: number | null;
  tvaAmount?: number | null;
  /** Sert à retrouver la remise d'un avoir, qui ne l'enregistre pas. */
  total?: number | null;
}

/** Décomposition fiscale d'une facture, d'un devis ou d'un avoir : même présentation et mêmes taux sur les trois fiches. */
export function DocumentTaxBreakdown(props: DocumentTaxBreakdownProps) {
  const settings = useStore((s) => s.settings);
  const discount = documentDiscount(props);
  const netHT = documentNetHT(props);
  const taxes = documentTaxLines(props, settings ?? {});
  const hasTva = taxes.some((t) => t.key === "tva");

  const cell = (label: string, value: React.ReactNode, key: string) => (
    <div key={key}>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-foreground tabular-nums whitespace-nowrap">{value}</dd>
    </div>
  );

  return (
    <div className="p-3.5 rounded-xl bg-secondary/30 border border-border/50 space-y-2.5">
      <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
        <Receipt className="w-3.5 h-3.5 text-primary" /> Décomposition fiscale
      </h4>
      <dl className="flex flex-wrap gap-x-8 gap-y-2.5 text-xs">
        {cell("Total brut HT", formatCurrency(props.subtotal), "brut")}
        {discount > 0 && cell("Remise", `-${formatCurrency(discount)}`, "remise")}
        {cell("Net HT", formatCurrency(netHT), "net")}
        {taxes.map((t) => cell(t.label, formatCurrency(t.amount), t.key))}
        {!hasTva && cell("TVA", "Exonérée", "tva-exo")}
      </dl>
    </div>
  );
}
