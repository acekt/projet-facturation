"use client";

import * as React from "react";
import { CalendarX2, Check, Hourglass, Pencil, Send, X, type LucideIcon } from "lucide-react";
import { StatusPill } from "@workspace/ui/components/status-badge";
import type { Tone } from "@workspace/ui/components/icon-tile";
import type { Quote } from "@/lib/store";
import { getLocalTodayIso } from "@/lib/utils";
import { quoteState, type QuoteStateKey } from "@/lib/utils/document-status";

export const QUOTE_LOOK: Record<QuoteStateKey, { tone: Tone; icon: LucideIcon }> = {
  draft: { tone: "neutre", icon: Pencil },
  waiting: { tone: "violet", icon: Hourglass },
  sent: { tone: "violet", icon: Send },
  converted: { tone: "turquoise", icon: Check },
  refused: { tone: "corail", icon: X },
  expired: { tone: "ambre", icon: CalendarX2 },
};

/** État d'un devis, identique dans la liste, les cartes et la fiche : un devis dont la date est passée est « Expiré ». */
export function QuoteStatusBadge({ quote, showValidity = false }: { quote: Quote; /** Affiche dessous le temps qu'il reste au client (listes). */ showValidity?: boolean }) {
  const { key, label, validity } = quoteState(quote, getLocalTodayIso());
  const pill = <StatusPill tone={QUOTE_LOOK[key].tone} icon={QUOTE_LOOK[key].icon}>{label}</StatusPill>;
  if (!showValidity || !validity) return pill;
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      {pill}
      <span className="pl-1 text-xs leading-4 whitespace-nowrap text-muted-foreground tabular-nums">{validity}</span>
    </span>
  );
}
