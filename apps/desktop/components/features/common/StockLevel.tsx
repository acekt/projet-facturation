import { CircleSlash, PackageCheck, TriangleAlert, type LucideIcon } from "lucide-react"
import type { Tone } from "@workspace/ui/components/icon-tile"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { cn } from "@/lib/utils"
import { getStockLevel, getStockQuantity, getStockThreshold, type StockItemLike, type StockLevel } from "@/lib/utils/stock-item"

/** Un seul libellé, une seule couleur et une seule icône par niveau de stock, sur toutes les pages (ADR-0109). */
export const STOCK_LOOK: Record<StockLevel, { label: string; tone: Tone; icon: LucideIcon }> = {
  in_stock: { label: "En stock", tone: "turquoise", icon: PackageCheck },
  low_stock: { label: "Stock faible", tone: "ambre", icon: TriangleAlert },
  out_of_stock: { label: "En rupture", tone: "corail", icon: CircleSlash },
}

export function StockLevelBadge({ item }: { item: StockItemLike }) {
  const { label, tone, icon } = STOCK_LOOK[getStockLevel(item)]
  return <StatusPill tone={tone} icon={icon}>{label}</StatusPill>
}

const TRACK: Record<StockLevel, { track: string; fill: string }> = {
  in_stock: { track: "bg-turquoise-soft", fill: "bg-turquoise" },
  low_stock: { track: "bg-ambre-soft", fill: "bg-ambre" },
  out_of_stock: { track: "bg-corail-soft", fill: "bg-corail" },
}

/** Le repère du seuil est toujours au quart de la barre : d'un article à l'autre, on compare la réserve d'un coup d'œil. */
const THRESHOLD_AT = 25

/** Jauge de réserve : pleine à partir de quatre fois le seuil d'alerte. Les nombres exacts sont écrits à côté. */
export function StockGauge({ item, className }: { item: StockItemLike; className?: string }) {
  const quantity = Math.max(0, getStockQuantity(item))
  const threshold = getStockThreshold(item)
  const { track, fill } = TRACK[getStockLevel(item)]
  const width = quantity === 0 ? 0 : threshold > 0 ? Math.min(100, (quantity / threshold) * THRESHOLD_AT) : 100
  return (
    <span aria-hidden="true" className={cn("relative block h-2 rounded-full", track, className)}>
      <span className={cn("absolute inset-y-0 left-0 min-w-2 rounded-full transition-[width] duration-300 motion-reduce:transition-none", fill, width === 0 && "hidden")} style={{ width: `${width}%` }} />
      {threshold > 0 && <span className="absolute -top-1 h-4 w-0.5 -translate-x-1/2 rounded-full bg-foreground" style={{ left: `${THRESHOLD_AT}%` }} />}
    </span>
  )
}
