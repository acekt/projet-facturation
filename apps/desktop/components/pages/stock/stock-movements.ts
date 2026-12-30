import { ClipboardCheck, PackageMinus, PackagePlus, ReceiptText, SlidersHorizontal, Undo2, type LucideIcon } from "lucide-react";
import type { Tone } from "@workspace/ui/components/icon-tile";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import type { StockItemLike } from "@/lib/utils/stock-item";
import { normalizeText } from "@/lib/utils/text";

/** Article suivi, tel que la page Stock le reçoit. */
export type StockItem = StockItemLike & { id: string; name: string; category?: string | null; unit?: string | null; trackStock?: number | null };

/** Mouvement tel que le serveur le renvoie. `serviceName` et `stockItemName` : seulement dans la liste de tous les articles. */
export interface StockMovementRow {
  id: string;
  serviceId?: string;
  type: string;
  quantity: number;
  previousStock?: number | null;
  newStock?: number | null;
  referenceDoc?: string | null;
  notes?: string | null;
  createdByName?: string | null;
  createdAt: string;
  serviceName?: string | null;
  stockItemName?: string | null;
}

/** Motif enregistré par l'inventaire et par « Ajuster » quand on corrige après avoir compté. */
export const COUNT_REASON = "Comptage";

export type MovementKey = "ENTRY" | "MANUAL_OUT" | "INVOICE" | "CREDIT_NOTE" | "ADJUSTMENT" | "OTHER";

/** Sens réel du mouvement : un ajustement peut augmenter ou réduire le stock. */
export function isStockIncrease(movement: Pick<StockMovementRow, "previousStock" | "newStock">, fallback: boolean): boolean {
  const before = Number(movement.previousStock);
  const after = Number(movement.newStock);
  if (movement.previousStock == null || movement.newStock == null || Number.isNaN(before) || Number.isNaN(after) || before === after) return fallback;
  return after > before;
}

function kindOf(type: string): { key: MovementKey; label: string; isEntry: boolean; tone: Tone; icon: LucideIcon } {
  switch ((type || "").toUpperCase().replace(/\s+/g, "_")) {
    case "IN":
    case "INVENTORY_IN":
    case "INITIAL":
      return { key: "ENTRY", label: "Entrée en stock", isEntry: true, tone: "turquoise", icon: PackagePlus };
    case "OUT":
    case "INVENTORY_OUT":
      return { key: "MANUAL_OUT", label: "Sortie manuelle", isEntry: false, tone: "ambre", icon: PackageMinus };
    case "INVOICE_DEDUCTION":
      return { key: "INVOICE", label: "Vente (facture)", isEntry: false, tone: "royal", icon: ReceiptText };
    case "CREDIT_NOTE_RESTOCK":
      return { key: "CREDIT_NOTE", label: "Retour (avoir)", isEntry: true, tone: "turquoise", icon: Undo2 };
    case "ADJUSTMENT":
      return { key: "ADJUSTMENT", label: "Ajustement", isEntry: true, tone: "violet", icon: SlidersHorizontal };
    default:
      return { key: "OTHER", label: type ? type.replace(/_/g, " ") : "—", isEntry: false, tone: "neutre", icon: SlidersHorizontal };
  }
}

export function describeMovement(movement: StockMovementRow) {
  const kind = kindOf(movement.type);
  const isEntry = isStockIncrease(movement, kind.isEntry);
  const counted = (kind.key === "ENTRY" || kind.key === "MANUAL_OUT") && normalizeText(movement.notes).startsWith(normalizeText(COUNT_REASON));
  const quantity = Math.abs(Number(movement.quantity) || 0).toLocaleString("fr-FR");
  return {
    ...kind,
    ...(counted ? { tone: "violet" as const, icon: ClipboardCheck } : {}),
    isEntry,
    /** « +20 », « −2 ». */
    signed: `${isEntry ? "+" : "−"}${quantity}`,
    /** D'où vient le mouvement : le document, sinon le motif saisi, sinon sa nature. */
    source: movement.referenceDoc ? displayDocumentNumber(movement.referenceDoc) : movement.notes?.trim() || kind.label,
  };
}

export const MOVEMENT_FILTERS: ReadonlyArray<{ value: MovementKey; label: string }> = [
  { value: "ENTRY", label: "Entrée en stock" },
  { value: "MANUAL_OUT", label: "Sortie manuelle" },
  { value: "INVOICE", label: "Vente (facture)" },
  { value: "CREDIT_NOTE", label: "Retour (avoir)" },
  { value: "ADJUSTMENT", label: "Ajustement" },
];

export interface CountDifference {
  item: StockItem;
  /** Quantité à ajouter (positive) ou à retirer (négative). */
  delta: number;
}

/**
 * Inventaire : ce qui a été compté, comparé à ce que l'application attend. Un champ laissé vide n'a pas été compté, il ne
 * change rien ; « 0 » est un vrai comptage.
 */
export function countDifferences(items: readonly StockItem[], counted: Record<string, string>): { checked: number; differences: CountDifference[] } {
  let checked = 0;
  const differences: CountDifference[] = [];
  for (const item of items) {
    const raw = (counted[item.id] ?? "").replace(/\s/g, "");
    if (!/^\d+$/.test(raw)) continue;
    checked += 1;
    const delta = Number(raw) - (Number(item.stockQuantity) || 0);
    if (delta !== 0) differences.push({ item, delta });
  }
  return { checked, differences };
}
