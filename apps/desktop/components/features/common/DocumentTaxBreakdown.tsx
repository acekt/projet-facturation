"use client";

import * as React from "react";
import { useStore } from "@/lib/store";
import { formatCurrency } from "@/lib/utils";
import { documentDiscount, documentNetHT, documentTaxLines } from "@/lib/utils/tax-rate";
import { DetailsRows, DetailsSection } from "@/components/features/common/DetailsDialog";

interface DocumentTaxBreakdownProps {
  subtotal: number;
  discount?: number | null;
  taxBase?: number | null;
  cssAmount?: number | null;
  tpsAmount?: number | null;
  tvaAmount?: number | null;
  /** Sert aussi à retrouver la remise d'un avoir, qui ne l'enregistre pas. */
  total?: number | null;
}

/** Du hors taxe au total : même présentation et mêmes taux sur les fiches des factures, des devis et des avoirs. */
export function DocumentTaxBreakdown(props: DocumentTaxBreakdownProps) {
  const settings = useStore((s) => s.settings);
  const discount = documentDiscount(props);
  const taxes = documentTaxLines(props, settings ?? {});

  const rows: Array<[string, React.ReactNode]> = [["Total brut HT", formatCurrency(props.subtotal)]];
  if (discount > 0) rows.push(["Remise", `−${formatCurrency(discount)}`], ["Net HT", formatCurrency(documentNetHT(props))]);
  for (const tax of taxes) rows.push([tax.label, formatCurrency(tax.amount)]);
  if (!taxes.some((tax) => tax.key === "tva")) rows.push(["TVA", "Exonérée"]);
  if (props.total != null) rows.push(["Total TTC", <strong key="ttc">{formatCurrency(props.total)}</strong>]);

  return (
    <DetailsSection title="Du hors taxe au total">
      <DetailsRows rows={rows} />
    </DetailsSection>
  );
}
