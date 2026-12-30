"use client";

import * as React from "react";
import { StepBubble } from "@/components/features/common/StepBubble";
import { cn } from "@/lib/utils";
import type { DraftStep } from "@/lib/utils/document-draft";

const ORDER: readonly DraftStep[] = ["client", "articles", "final"];

/** Ce qu'il reste à faire sur un document. Un clic amène à l'étape : rien n'est imposé dans l'ordre (ADR-0109). */
export function EditorSteps({
  current,
  finalLabel,
  finalDetail,
  onSelect,
}: {
  current: DraftStep;
  /** « Vérifier » pour une facture, « Enregistrer » pour un devis. */
  finalLabel: string;
  /** Suite du libellé, quand la page est assez large : « et émettre ». */
  finalDetail?: string;
  onSelect: (step: DraftStep) => void;
}) {
  const labels: Record<DraftStep, string> = { client: "Client", articles: "Articles", final: finalLabel };
  const position = ORDER.indexOf(current);
  return (
    <ol aria-label="Étapes" className="flex items-center gap-1">
      {ORDER.map((step, index) => {
        const isDone = index < position;
        const isCurrent = index === position;
        return (
          <li key={step} className="flex items-center gap-1">
            {index > 0 && <span aria-hidden="true" className={cn("h-0.5 w-5 rounded-full @min-[860px]/editeur:w-8.5", index <= position ? "bg-turquoise" : "bg-border")} />}
            <button
              type="button"
              aria-current={isCurrent ? "step" : undefined}
              onClick={() => onSelect(step)}
              className={cn(
                "flex h-(--commande) cursor-pointer items-center gap-2.5 rounded-full text-sm font-medium transition-colors focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ring",
                isCurrent ? "bg-card pr-3.5 pl-1.5 font-semibold text-foreground shadow-sm" : "px-1.5 text-muted-foreground hover:text-foreground @min-[740px]/editeur:pr-3.5"
              )}
            >
              <StepBubble number={index + 1} state={isDone ? "done" : isCurrent ? "current" : "next"} />
              <span className={cn(!isCurrent && "sr-only @min-[740px]/editeur:not-sr-only")}>
                {labels[step]}
                {step === "final" && finalDetail && <span className="hidden @min-[740px]/editeur:inline"> {finalDetail}</span>}
              </span>
              {isDone && <span className="sr-only">, terminé</span>}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
