/** Règles communes aux articles suivis en stock (ADR-0106) : page Stock, alertes, services et export. */
export interface StockItemLike {
  name?: string | null;
  stockItemName?: string | null;
  stockQuantity?: number | null;
  minStockAlert?: number | null;
  unitPrice?: number | null;
}

const PURCHASE_PREFIX =
  /^(achat\s+et\s+installation\s+d['’]|achat\s+et\s+installation\s+de\s+|achat\s+d['’]|achat\s+de\s+|achat\s+|fourniture\s+et\s+pose\s+d['’]|fourniture\s+et\s+pose\s+de\s+|fourniture\s+d['’]|fourniture\s+de\s+|vente\s+d['’]|vente\s+de\s+)/i;

/** Nom de l'article physique : « Vente de détecteur » → « Détecteur », sauf si un nom d'article a été saisi. */
export function getStockItemName(item: StockItemLike): string {
  const own = item.stockItemName?.trim();
  if (own) return own;
  const name = item.name?.trim() ?? "";
  const cleaned = name.replace(PURCHASE_PREFIX, "").trim();
  if (!cleaned) return name || "Article";
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export type StockLevel = "in_stock" | "low_stock" | "out_of_stock";

export const getStockQuantity = (item: StockItemLike) => Number(item.stockQuantity) || 0;
export const getStockThreshold = (item: StockItemLike) => Number(item.minStockAlert ?? 5);

/** Rupture à 0 ; stock faible à partir du seuil d'alerte inclus (même règle que le serveur). */
export function getStockLevel(item: StockItemLike): StockLevel {
  const quantity = getStockQuantity(item);
  if (quantity <= 0) return "out_of_stock";
  return quantity <= getStockThreshold(item) ? "low_stock" : "in_stock";
}

/** Valeur au prix de vente HT ; une quantité négative ne retire rien au total. */
export function getStockValue(item: StockItemLike): number {
  return Math.max(0, getStockQuantity(item)) * Math.round(Number(item.unitPrice) || 0);
}

/** Ce qui suit un nombre écrit en grand : « en stock », ou « Lot en stock » quand l'article a sa propre unité. */
export function stockUnitSuffix(unit?: string | null): string {
  const label = unit?.trim() || "Unité";
  return /^unités?$/i.test(label) ? "en stock" : `${label} en stock`;
}

/** « 12 unités », « 3 Lot » : seule l'unité par défaut s'accorde, les autres sont écrites comme saisies. */
export function formatStockQuantity(quantity: number, unit?: string | null): string {
  const label = unit?.trim() || "Unité";
  const count = quantity.toLocaleString("fr-FR");
  if (/^unités?$/i.test(label)) return `${count} unité${Math.abs(quantity) > 1 ? "s" : ""}`;
  return `${count} ${label}`;
}
