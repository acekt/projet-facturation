"use client";

import * as React from "react";
import { ArrowLeftRight, PackagePlus } from "lucide-react";
import { Button } from "@workspace/ui/components/button";
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile";
import { StockGauge } from "@/components/features/common/StockLevel";
import { categoryIcon } from "@/components/pages/services/ServiceIcon";
import { cn, formatNumberOnly } from "@/lib/utils";
import { getStockItemName, getStockLevel, getStockQuantity, getStockThreshold, stockUnitSuffix, type StockLevel } from "@/lib/utils/stock-item";
import { AdjustStockPopover } from "./AdjustStockPopover";
import type { StockItem } from "./stock-movements";

const LEVEL: Record<StockLevel, { tone: Tone; outline: string; ink: string }> = {
  in_stock: { tone: "royal", outline: "", ink: "text-muted-foreground" },
  low_stock: { tone: "ambre", outline: "shadow-[inset_0_0_0_1.5px_var(--ambre),var(--shadow-sm)]", ink: "font-semibold text-ambre-ink" },
  out_of_stock: { tone: "corail", outline: "shadow-[inset_0_0_0_1.5px_var(--corail),var(--shadow-sm)]", ink: "font-semibold text-corail-ink" },
};

interface StockCardProps {
  item: StockItem;
  /** Entrées, sorties et ajustements : administrateur et opérateur. */
  canRecord: boolean;
  onOpenHistory: (item: StockItem) => void;
  onAddStock: (item: StockItem) => void;
  onRecorded: () => void;
}

/** Un article : ce qu'il reste, en grand, et sa réserve par rapport au seuil d'alerte. */
export function StockCard({ item, canRecord, onOpenHistory, onAddStock, onRecorded }: StockCardProps) {
  const name = getStockItemName(item);
  const level = getStockLevel(item);
  const { tone, outline, ink } = LEVEL[level];
  const needsStock = level !== "in_stock";
  return (
    <article data-entity-id={item.id} data-level={level} aria-label={name} className={cn("@container/article panel flex min-w-0 flex-col px-4.5 pt-4 pb-4.5", outline)}>
      <div className="flex items-center gap-3">
        <IconBubble icon={categoryIcon(item)} tone={tone} className="size-11 [&_svg]:size-5.25" />
        <div className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-base leading-snug font-semibold break-words text-foreground" title={name === item.name ? name : `${name}, service «\u00a0${item.name}\u00a0»`}>{name}</h3>
          <p className="truncate text-sm text-muted-foreground tabular-nums">{formatNumberOnly(Math.round(Number(item.unitPrice) || 0))} FCFA HT</p>
        </div>
      </div>
      {/* Un nom sur deux lignes ne décale pas les quantités : elles restent alignées d'une carte à l'autre. */}
      <div className="mt-auto flex items-end justify-between gap-3 pt-2.5 pb-2.5">
        <p className="min-w-0 truncate text-base text-muted-foreground">
          <span className="mr-1.5 text-3xl leading-none font-bold tracking-[-0.03em] text-foreground tabular-nums">{formatNumberOnly(getStockQuantity(item))}</span>
          {stockUnitSuffix(item.unit)}
        </p>
        <p className={cn("shrink-0 pb-0.5 text-sm tabular-nums", ink)}>{level === "out_of_stock" ? "En rupture, seuil" : "Seuil"} {formatNumberOnly(getStockThreshold(item))}</p>
      </div>
      <StockGauge item={item} />
      <div className="flex gap-2 pt-4">
        {needsStock && canRecord ? (
          <Button type="button" className="min-w-0 flex-1" onClick={() => onAddStock(item)}>
            <PackagePlus />
            <span className="truncate">Entrée<span className="sr-only @min-[270px]/article:not-sr-only"> de stock</span></span>
          </Button>
        ) : (
          <Button type="button" variant="outline" className="min-w-0 flex-1" onClick={() => onOpenHistory(item)}>
            <ArrowLeftRight />
            <span className="truncate">Mouvements</span>
          </Button>
        )}
        {needsStock && canRecord && (
          <Button type="button" variant="outline" size="icon" title="Mouvements" onClick={() => onOpenHistory(item)}>
            <ArrowLeftRight />
            <span className="sr-only">Mouvements&nbsp;: {name}</span>
          </Button>
        )}
        {canRecord && (
          <AdjustStockPopover
            item={item}
            onRecorded={onRecorded}
            trigger={
              <Button type="button" variant={needsStock ? "outline" : "soft"} className="px-3.5">
                Ajuster<span className="sr-only">&nbsp;: {name}</span>
              </Button>
            }
          />
        )}
      </div>
    </article>
  );
}
