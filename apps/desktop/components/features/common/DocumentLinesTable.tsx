"use client";

import * as React from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { formatCurrency } from "@/lib/utils";
import { DetailsSection } from "@/components/features/common/DetailsDialog";

interface DocumentLine {
  id?: string | null;
  description?: string | null;
  quantity: number;
  unitPrice: number;
  total?: number | null;
}

/**
 * Lignes d'une facture, d'un devis ou d'un avoir (ADR-0106) : les trois fiches avaient chacune leur tableau, avec des
 * titres et des chiffres différents, et une seconde barre de défilement dans la fenêtre.
 */
export function DocumentLinesTable({ items }: { items: readonly DocumentLine[] }) {
  return (
    <DetailsSection title={items.length > 1 ? `${items.length} lignes` : "Lignes du document"}>
      <div className="overflow-hidden rounded-xl border border-border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Désignation</TableHead>
              <TableHead className="text-right">Quantité</TableHead>
              <TableHead className="text-right max-sm:hidden">Prix unitaire HT</TableHead>
              <TableHead className="text-right">Total HT</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => (
              <TableRow key={item.id || index}>
                <TableCell className="font-medium break-words whitespace-pre-line">{item.description || "—"}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{Number(item.quantity).toLocaleString("fr-FR")}</TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums max-sm:hidden">{formatCurrency(item.unitPrice)}</TableCell>
                <TableCell className="text-right font-semibold whitespace-nowrap tabular-nums">
                  {formatCurrency(item.total ?? item.quantity * item.unitPrice)}
                </TableCell>
              </TableRow>
            ))}
            {items.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="py-5 text-center text-muted-foreground">
                  Aucune ligne sur ce document
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </DetailsSection>
  );
}
