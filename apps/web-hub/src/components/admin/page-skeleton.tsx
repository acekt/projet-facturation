import { cn } from "@workspace/ui/lib/utils";

/** Attente d'une rubrique : mêmes blocs que l'écran affiché ensuite (en-tête, indicateurs, liste), pour qu'il ne saute pas. */
export function HubPageSkeleton({ label, cards = 0 }: { label: string; cards?: 0 | 3 | 4 | 6 }) {
  return (
    <div className="space-y-6 animate-pulse" role="status" aria-label={label}>
      <div className="h-28 rounded-2xl bg-card border border-border" />
      {cards > 0 && (
        <div className={cn("grid grid-cols-1 gap-4", cards === 3 && "sm:grid-cols-3", cards === 4 && "sm:grid-cols-2 xl:grid-cols-4", cards === 6 && "sm:grid-cols-2 xl:grid-cols-3")}>
          {Array.from({ length: cards }, (_, i) => (
            <div key={i} className="h-36 rounded-xl bg-card border border-border" />
          ))}
        </div>
      )}
      <div className="h-96 rounded-2xl bg-card border border-border" />
    </div>
  );
}
