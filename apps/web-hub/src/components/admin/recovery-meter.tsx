import { Meter } from "@workspace/ui/components/meter";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { cn } from "@workspace/ui/lib/utils";
import { formatPercent } from "@/lib/format";

/** Seuils du taux de recouvrement, les mêmes partout : 80 % et plus, 60 % et plus, en dessous. */
export const recoveryTone = (rate: number): Tone => (rate >= 80 ? "turquoise" : rate >= 60 ? "ambre" : "corail");

const INK: Partial<Record<Tone, string>> = { turquoise: "text-turquoise-ink", ambre: "text-ambre-ink", corail: "text-corail-ink" };

/** Part du facturé déjà réglée. */
export function RecoveryMeter({ rate, className }: { rate: number | null; className?: string }) {
  if (rate === null) return <span className={cn("text-sm text-muted-foreground", className)}>Aucune facture</span>;
  const tone = recoveryTone(rate);
  return (
    <span className={cn("block", className)}>
      <span className={cn("block pb-1 text-sm font-semibold tabular-nums", INK[tone])}>{formatPercent(rate)}</span>
      <Meter share={rate} tone={tone} />
    </span>
  );
}
