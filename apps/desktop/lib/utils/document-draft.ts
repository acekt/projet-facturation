import { computeItemTotal } from "@/lib/math-logic";
import type { Client, DraftItem, Service, Settings } from "@/lib/store";
import { listInWords } from "@/lib/utils/french";
import { documentDatesError } from "@/lib/utils/iso-date";

/**
 * Règles communes aux éditeurs de facture et de devis (ADR-0106).
 * Chaque éditeur avait sa copie : les contrôles, les messages et les valeurs par défaut avaient fini par diverger.
 */

export function emptyDraftItem(): DraftItem {
  return { id: crypto.randomUUID(), description: "", quantity: 1, unitPrice: 0, total: 0 };
}

interface StoredItem {
  id?: string | null;
  serviceId?: string | null;
  description?: string | null;
  quantity?: number | null;
  unitPrice?: number | null;
  total?: number | null;
}

/** Lignes d'un document enregistré (ou préparé par l'assistant) → lignes modifiables. Au moins une ligne. */
export function toDraftItems(items: readonly StoredItem[] | null | undefined): DraftItem[] {
  if (!items || items.length === 0) return [emptyDraftItem()];
  return items.map((item) => ({
    id: item.id || crypto.randomUUID(),
    serviceId: item.serviceId ?? undefined,
    description: item.description || "",
    quantity: Number(item.quantity) || 1,
    unitPrice: Math.round(Number(item.unitPrice) || 0),
    total: Math.round(Number(item.total) || 0),
  }));
}

/** Client du document : la fiche actuelle si elle existe, sinon le nom gardé sur le document. */
export function toDraftClient(
  clients: readonly Client[],
  doc: { clientId: string; clientName: string; clientEmail?: string | null }
): Client {
  return (
    clients.find((c) => c.id === doc.clientId) ||
    ({ id: doc.clientId, name: doc.clientName, email: doc.clientEmail || null, phone: "", address: "" } as Client)
  );
}

/** Article du catalogue correspondant à une ligne : par identifiant, sinon par nom (anciennes lignes). */
export function findItemService(
  services: readonly Service[],
  item: Pick<DraftItem, "serviceId" | "description">
): Service | undefined {
  if (item.serviceId) {
    const byId = services.find((s) => s.id === item.serviceId);
    if (byId) return byId;
  }
  const name = item.description?.trim().toLowerCase();
  return name ? services.find((s) => s.name.trim().toLowerCase() === name) : undefined;
}

const isTracked = (service: Service | undefined): service is Service => Number(service?.trackStock) === 1;

/** Applique une modification à une ligne et recalcule son total. */
export function patchDraftItem(
  item: DraftItem,
  field: keyof DraftItem,
  value: string | number,
  services: readonly Service[]
): DraftItem {
  const next = { ...item, [field]: value } as DraftItem;
  if (field === "quantity") next.quantity = Math.max(0, Number(value) || 0);
  if (field === "unitPrice") next.unitPrice = Math.max(0, Math.round(Number(value) || 0));
  if (field === "description") {
    const service = findItemService(services, { serviceId: next.serviceId, description: String(value) });
    if (service && service.name === value) {
      next.serviceId = service.id;
      next.unitPrice = Math.round(Number(service.unitPrice) || 0);
    }
  }
  next.total = computeItemTotal(Number(next.quantity) || 0, Number(next.unitPrice) || 0);
  return next;
}

export interface DraftLineProblem {
  itemId: string;
  line: number;
  field: "service" | "quantity" | "unitPrice";
  message: string;
}

/** Un problème au plus par ligne : le premier à corriger. */
export function draftLineProblems(items: readonly DraftItem[], services: readonly Service[]): DraftLineProblem[] {
  const problems: DraftLineProblem[] = [];
  const seen = new Map<string, number>();
  items.forEach((item, index) => {
    const line = index + 1;
    const report = (field: DraftLineProblem["field"], message: string) =>
      problems.push({ itemId: String(item.id), line, field, message });
    if (!item.description?.trim()) {
      return report("service", items.length > 1 ? "Choisissez une prestation ou supprimez la ligne." : "Choisissez une prestation.");
    }

    const service = findItemService(services, item);
    const key = service?.id || item.serviceId || item.description.trim().toLowerCase();
    const first = seen.get(key);
    if (first === undefined) seen.set(key, line);

    const quantity = Number(item.quantity) || 0;
    if (quantity <= 0) return report("quantity", "La quantité doit être supérieure à 0.");
    if (Number(item.unitPrice) < 0) return report("unitPrice", "Le prix unitaire ne peut pas être négatif.");
    if (isTracked(service) && !Number.isInteger(quantity)) {
      return report("quantity", `« ${service.name} » est suivi en stock : la quantité doit être un nombre entier.`);
    }
    if (first !== undefined) {
      report("service", `Cette prestation figure déjà à la ligne ${first}. Regroupez les quantités sur une seule ligne.`);
    }
  });
  return problems;
}

/** Premier problème trouvé dans les lignes, avec le numéro de la ligne concernée ; `null` si tout est correct. */
export function draftItemsError(items: readonly DraftItem[], services: readonly Service[]): string | null {
  if (items.length === 0) return "Ajoutez au moins une prestation.";
  const [first] = draftLineProblems(items, services);
  return first ? `Ligne ${first.line} : ${first.message.charAt(0).toLowerCase()}${first.message.slice(1)}` : null;
}

export interface DocumentDraftErrors {
  client: string | null;
  date: string | null;
  secondaryDate: string | null;
  lines: DraftLineProblem[];
  discount: string | null;
}

/** Tous les problèmes d'un document en cours de saisie, rangés par champ pour être affichés à l'endroit concerné. */
export function documentDraftErrors(
  kind: "facture" | "devis",
  draft: {
    client: Pick<Client, "status"> | null;
    date: string;
    secondaryDate: string;
    items: readonly DraftItem[];
    discount: number;
    subtotal: number;
  },
  services: readonly Service[]
): DocumentDraftErrors {
  const inactive = String(draft.client?.status || "active").toLowerCase() === "inactive";
  return {
    client: !draft.client
      ? "Sélectionnez un client."
      : inactive
        ? "Ce client est inactif. Réactivez-le dans la page Clients pour lui émettre un document."
        : null,
    date: draft.date ? null : kind === "facture" ? "Indiquez la date de la facture." : "Indiquez la date du devis.",
    secondaryDate: documentDatesError(kind, draft.date, draft.secondaryDate),
    lines: draftLineProblems(draft.items, services),
    discount: draft.discount > draft.subtotal ? "La remise dépasse le total brut HT." : null,
  };
}

export const hasDraftErrors = (errors: DocumentDraftErrors) =>
  Boolean(errors.client || errors.date || errors.secondaryDate || errors.discount || errors.lines.length > 0);

export type DraftStep = "client" | "articles" | "final";

/** Étape où en est la saisie : ce qu'il reste à compléter, puis la vérification (ADR-0109). */
export const currentDraftStep = (errors: DocumentDraftErrors): DraftStep =>
  errors.client ? "client" : errors.lines.length > 0 ? "articles" : "final";

export interface StockShortage {
  name: string;
  requested: number;
  available: number;
}

/** Articles suivis en stock que l'émission de la facture fait sortir, quantités regroupées par article. */
export function stockLeaving(items: readonly DraftItem[], services: readonly Service[]): StockShortage[] {
  const requested = new Map<string, number>();
  const byId = new Map<string, Service>();
  for (const item of items) {
    const service = findItemService(services, item);
    if (!isTracked(service)) continue;
    byId.set(service.id, service);
    requested.set(service.id, (requested.get(service.id) || 0) + (Number(item.quantity) || 0));
  }
  return [...requested.entries()].map(([id, quantity]) => ({
    name: byId.get(id)!.name,
    requested: quantity,
    available: Number(byId.get(id)!.stockQuantity) || 0,
  }));
}

/** Articles suivis en stock dont la quantité demandée dépasse la quantité disponible. */
export const stockShortages = (items: readonly DraftItem[], services: readonly Service[]): StockShortage[] =>
  stockLeaving(items, services).filter((entry) => entry.requested > entry.available);

export interface TaxFlags {
  css: boolean;
  tps: boolean;
  tva: boolean;
}

/** Taxes appliquées, telles qu'elles se lisent à côté de leur montant : « CSS et TVA ». */
export const appliedTaxNames = (flags: TaxFlags): string =>
  listInWords([flags.css && "CSS", flags.tps && "TPS", flags.tva && "TVA"].filter((name): name is string => Boolean(name)));

type RateSettings = Partial<Pick<Settings, "cssRate" | "tpsRate" | "tvaRate">>;

/**
 * Taxes cochées sur un nouveau document : celles du régime choisi dans les paramètres.
 * Avant, CSS et TVA étaient toujours cochées : une entreprise au régime TPS ou exonérée (taux à 0 %) facturait quand
 * même 1 % de CSS et 18 % de TVA si l'on n'y prenait pas garde.
 */
export function defaultTaxFlags(settings: RateSettings): TaxFlags {
  const tva = Number(settings.tvaRate ?? 18) > 0;
  return {
    css: Number(settings.cssRate ?? 1) > 0,
    // TVA et TPS s'excluent : la TPS n'est proposée d'office que si l'entreprise n'est pas assujettie à la TVA.
    tps: !tva && Number(settings.tpsRate ?? 0) > 0,
    tva,
  };
}

/** Taxes d'un document enregistré, relues dans ses montants ; un document à zéro garde celles du régime. */
export function storedTaxFlags(
  doc: { subtotal?: number | null; cssAmount?: number | null; tpsAmount?: number | null; tvaAmount?: number | null } | null | undefined,
  settings: RateSettings
): TaxFlags {
  if (!doc || !(Number(doc.subtotal) > 0)) return defaultTaxFlags(settings);
  return { css: Number(doc.cssAmount) > 0, tps: Number(doc.tpsAmount) > 0, tva: Number(doc.tvaAmount) > 0 };
}

/** Taux appliqués quand une taxe est cochée : celui des paramètres, sinon le taux légal (même règle que le serveur). */
export function editorTaxRates(settings: RateSettings): { cssRate: number; tpsRate: number; tvaRate: number } {
  return {
    cssRate: Number(settings.cssRate) || 1,
    tpsRate: Number(settings.tpsRate) || 9.5,
    tvaRate: Number(settings.tvaRate) || 18,
  };
}
