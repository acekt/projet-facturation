import { cn } from "@workspace/ui/lib/utils";
import { formatPercent } from "@/lib/format";

/** Taux de recouvrement avec les mêmes seuils partout : 80 % et plus, 60 % et plus, en dessous. */
export function RecoveryMeter({ rate, className }: { rate: number | null; className?: string }) {
  if (rate === null) return <span className={cn("text-xs text-muted-foreground", className)}>Aucune facture</span>;
  const tone = rate >= 80 ? "good" : rate >= 60 ? "medium" : "low";
  return (
    <div className={cn("space-y-1", className)}>
      <div
        className={cn(
          "text-xs font-semibold tabular-nums",
          tone === "good" && "text-emerald-700 dark:text-emerald-400",
          tone === "medium" && "text-amber-700 dark:text-amber-400",
          tone === "low" && "text-destructive",
        )}
      >
        {formatPercent(rate)}
      </div>
      <div className="w-full bg-secondary h-1.5 rounded-full overflow-hidden" aria-hidden="true">
        <div
          className={cn("h-full rounded-full", tone === "good" && "bg-accent", tone === "medium" && "bg-amber-500", tone === "low" && "bg-destructive")}
          style={{ width: `${Math.min(100, Math.max(0, rate))}%` }}
        />
      </div>
    </div>
  );
}
