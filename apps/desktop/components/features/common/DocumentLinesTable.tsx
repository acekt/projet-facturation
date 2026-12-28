"use client";

import * as React from "react";
import { FileText } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@workspace/ui/components/table";
import { formatCurrency } from "@/lib/utils";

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
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
        <FileText className="w-3.5 h-3.5 text-primary" aria-hidden="true" /> Lignes du document ({items.length})
      </h4>
      <div className="rounded-lg border border-border overflow-hidden">
        <Table className="text-xs">
          <TableHeader className="bg-muted">
            <TableRow className="hover:bg-transparent">
              <TableHead className="px-3 py-2 h-8">Désignation</TableHead>
              <TableHead className="px-3 py-2 h-8 text-right w-16">Quantité</TableHead>
              <TableHead className="px-3 py-2 h-8 text-right w-28">Prix unitaire HT</TableHead>
              <TableHead className="px-3 py-2 h-8 text-right w-28">Total HT</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => (
              <TableRow key={item.id || index}>
                <TableCell className="px-3 py-2 font-medium whitespace-pre-line break-words">{item.description || "—"}</TableCell>
                <TableCell className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{Number(item.quantity).toLocaleString("fr-FR")}</TableCell>
                <TableCell className="px-3 py-2 text-right tabular-nums whitespace-nowrap">{formatCurrency(item.unitPrice)}</TableCell>
                <TableCell className="px-3 py-2 text-right font-semibold tabular-nums whitespace-nowrap">
                  {formatCurrency(item.total ?? item.quantity * item.unitPrice)}
                </TableCell>
              </TableRow>
            ))}
            {items.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={4} className="px-3 py-4 text-center text-muted-foreground">
                  Aucune ligne sur ce document
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
