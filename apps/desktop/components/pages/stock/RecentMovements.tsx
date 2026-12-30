"use client";

import * as React from "react";
import { getRecentStockMovements } from "@/app/actions/stock.actions";
import { IconBubble } from "@workspace/ui/components/icon-tile";
import { CardEmpty, CardLink } from "@/components/features/common/SectionCard";
import { cn, formatNumberOnly } from "@/lib/utils";
import { formatTimestamp, formatTimestampCompact } from "@/lib/utils/date-time";
import { getStockItemName } from "@/lib/utils/stock-item";
import { describeMovement, type StockMovementRow } from "./stock-movements";

const SHOWN = 7;

/** Derniers mouvements, relus à chaque changement de `version` (un mouvement vient d'être enregistré, le stock a été relu). */
function useRecentMovements(version: number) {
  const [state, setState] = React.useState<{ rows: StockMovementRow[] | null; failed: boolean }>({ rows: null, failed: false });
  React.useEffect(() => {
    let current = true;
    getRecentStockMovements(SHOWN)
      .then((response) => {
        if (!current) return;
        if (response.success && Array.isArray(response.data)) setState({ rows: response.data as StockMovementRow[], failed: false });
        else setState((known) => ({ rows: known.rows, failed: true }));
      })
      .catch(() => current && setState((known) => ({ rows: known.rows, failed: true })));
    return () => {
      current = false;
    };
  }, [version]);
  return state;
}

/** Colonne de droite : ce qui a bougé, par qui, et ce que vaut le stock. */
export function RecentMovements({ version, totalValue, onOpenAll, className }: { version: number; totalValue: number; onOpenAll: () => void; className?: string }) {
  const titleId = React.useId();
  const { rows, failed } = useRecentMovements(version);
  return (
    <section aria-labelledby={titleId} className={cn("panel flex max-h-full min-h-0 flex-col overflow-hidden", className)}>
      <div className="flex shrink-0 items-center justify-between gap-3 px-5.5 pt-5 pb-1.5">
        <h2 id={titleId} className="title-card">Derniers mouvements</h2>
        {rows && rows.length > 0 && <CardLink onClick={onOpenAll}>Tout voir</CardLink>}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5.5 pb-1">
        {rows === null ? (
          <p role="status" className="py-6 text-sm text-muted-foreground">{failed ? "Les mouvements ne peuvent pas être lus pour le moment." : "Lecture des mouvements…"}</p>
        ) : rows.length === 0 ? (
          <div className="py-2">
            <CardEmpty>Les entrées, les ventes et les corrections s&apos;afficheront ici.</CardEmpty>
          </div>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((row) => {
              const movement = describeMovement(row);
              const name = getStockItemName({ name: row.serviceName, stockItemName: row.stockItemName });
              const detail = [movement.source, row.createdByName].filter(Boolean).join(", ");
              // Le prénom suffit dans la colonne ; le nom entier est dans l'info-bulle et dans « Tout voir ».
              const short = [movement.source, row.createdByName?.trim().split(/\s+/)[0]].filter(Boolean).join(", ");
              return (
                <li key={row.id} className="flex items-center gap-3 py-2.75">
                  <IconBubble icon={movement.icon} tone={movement.tone} className="size-9.5" />
                  <div className="min-w-0 flex-1 leading-snug">
                    <p className="line-clamp-2 text-sm leading-snug font-semibold break-words" title={name}>{name}</p>
                    <p className="truncate text-xs text-muted-foreground" title={detail}>{short}</p>
                  </div>
                  <div className="shrink-0 text-right leading-snug">
                    <p className="text-sm font-bold tabular-nums">{movement.signed}</p>
                    <p className="text-xs text-muted-foreground tabular-nums" title={formatTimestamp(row.createdAt)}>{formatTimestampCompact(row.createdAt)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="m-3.5 mt-2 flex shrink-0 items-baseline justify-between gap-3 rounded-xl bg-surface-sunken px-4 py-3.5 text-sm text-muted-foreground">
        Valeur au prix de vente
        <span className="text-xl font-bold tracking-[-0.02em] whitespace-nowrap text-foreground tabular-nums">{formatNumberOnly(totalValue)}</span>
      </p>
    </section>
  );
}
