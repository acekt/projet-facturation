"use client";

import * as React from "react";
import { ArrowLeft } from "lucide-react";
import { Button } from "@workspace/ui/components/button";

/** En-tête d'un éditeur (facture, devis, compte) : retour, titre, état de la saisie, puis les étapes (ADR-0109). */
export function EditorHeader({
  title,
  status,
  onBack,
  backLabel = "Retour",
  children,
}: {
  title: string;
  /** Sous le titre : brouillon enregistré, ce que la page permet. */
  status?: React.ReactNode;
  onBack: () => void;
  backLabel?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-0 flex-[1_1_280px] items-center gap-3.5">
        <Button type="button" variant="outline" size="icon" onClick={onBack} title={backLabel}>
          <ArrowLeft />
          <span className="sr-only">{backLabel}</span>
        </Button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl leading-tight font-bold tracking-[-0.03em]">{title}</h1>
          {status && <div className="min-h-[1.45em] text-sm text-muted-foreground">{status}</div>}
        </div>
      </div>
      {children}
    </div>
  );
}
