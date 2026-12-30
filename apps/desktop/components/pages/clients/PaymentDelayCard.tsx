"use client";

import * as React from "react";
import { Timer } from "lucide-react";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { CardEmpty, SectionCard } from "@/components/features/common/SectionCard";
import { cn, formatCurrency } from "@/lib/utils";
import type { SettlementDelay } from "@/lib/utils/client-file";
import { isLateSettlement } from "@/lib/utils/client-file";
import { formatDayInWords } from "@/lib/utils/date-time";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { capitalize } from "@/lib/utils/french";

/** Les dernières factures soldées : assez pour voir une habitude, assez peu pour lire chaque barre. */
const SHOWN = 5;
const HEIGHT = 168;
const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
const inDays = (count: number) => `${count} jour${count > 1 ? "s" : ""}`;

/** Jours entre l'émission et le règlement, facture par facture. Une barre s'ouvre sur sa facture. */
export function PaymentDelayCard({ delays, todayIso, onOpen }: { delays: SettlementDelay[]; todayIso: string; onOpen: (invoiceId: string) => void }) {
  const shown = delays.slice(-SHOWN);
  const top = Math.max(1, ...shown.flatMap((delay) => [delay.days, delay.allowed ?? 0])) * 1.16;
  const heightOf = (days: number) => Math.round((days / top) * HEIGHT);
  // Une facture payable à réception n'accorde aucun jour : sa ligne se confondrait avec l'axe.
  const allowed = new Set(shown.map((delay) => delay.allowed).filter(Boolean));

  return (
    <SectionCard
      title="Délai de paiement"
      hint="Jours entre l'émission et le règlement"
      action={
        allowed.size > 0 ? (
          <span className="inline-flex items-center gap-2 pt-2 text-xs text-muted-foreground">
            <span aria-hidden="true" className="w-5 border-t-[1.5px] border-dashed border-muted-foreground" />
            Échéance{allowed.size === 1 && `, ${inDays([...allowed][0]!)}`}
          </span>
        ) : undefined
      }
    >
      {shown.length === 0 ? (
        <CardEmpty icon={<IconBubble icon={Timer} tone="violet" />}>Le délai s&apos;affichera après la première facture soldée.</CardEmpty>
      ) : (
        <div className="pt-5">
          <div className="relative border-b border-border" style={{ height: HEIGHT }}>
            <ul className="absolute inset-0 flex justify-around">
              {shown.map((delay, index) => {
                const late = isLateSettlement(delay);
                // La bulle reste dans la carte : vers la droite pour les premières barres, vers la gauche pour les dernières.
                const side = Math.sign(index - (shown.length - 1) / 2);
                return (
                  <li key={delay.id} className="relative flex h-full min-w-0 flex-1 justify-center">
                    {Boolean(delay.allowed) && (
                      <span aria-hidden="true" className="absolute inset-x-0 border-t-[1.5px] border-dashed border-muted-foreground/70" style={{ bottom: heightOf(delay.allowed!) }} />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpen(delay.id)}
                      aria-label={`${displayDocumentNumber(delay.number)}, ${formatCurrency(delay.amount)}, réglée en ${inDays(delay.days)}${late ? ", après l'échéance" : ""}`}
                      className="group flex h-full cursor-pointer flex-col items-center justify-end rounded-lg px-2 focus-visible:outline-3 focus-visible:outline-ring"
                    >
                      <span className={cn("relative rounded-md bg-card px-1 pb-0.5 text-[15px] font-bold tabular-nums", late && "text-corail-ink")}>{delay.days}</span>
                      <span
                        className={cn("relative w-6 rounded-t-[5px] transition-[filter] group-hover:brightness-110", late ? "bg-corail" : "bg-turquoise")}
                        style={{ height: Math.max(3, heightOf(delay.days)) }}
                      />
                      <span
                        className={cn(
                          "pointer-events-none absolute bottom-full z-10 rounded-xl bg-[#0b1a47] px-3 py-2 text-left text-xs leading-snug whitespace-nowrap text-white opacity-0 shadow-lg transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
                          side < 0 ? "left-0" : side > 0 ? "right-0" : "left-1/2 -translate-x-1/2"
                        )}
                      >
                        {displayDocumentNumber(delay.number)}, réglée le {formatDayInWords(delay.settledOn, todayIso)}
                        <strong className="block tabular-nums">{formatCurrency(delay.amount)}</strong>
                        {late && <span className="block">Échéance dépassée de {inDays(delay.days - delay.allowed!)}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <div aria-hidden="true" className="flex justify-around pt-2 text-xs text-muted-foreground">
            {shown.map((delay) => (
              <span key={delay.id} className="min-w-0 flex-1 text-center">{capitalize(monthFormat.format(new Date(`${delay.issuedOn}T00:00:00Z`)))}</span>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
