import {
  Briefcase,
  CodeXml,
  GraduationCap,
  HardHat,
  Lightbulb,
  Package,
  Palette,
  ShieldCheck,
  Sparkles,
  Truck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { InitialsAvatar } from "@workspace/ui/components/icon-tile";
import type { Service } from "@/lib/store";
import { normalizeText } from "@/lib/utils/text";

export const isTrackedService = (service: Pick<Service, "trackStock">): boolean => Number(service.trackStock) === 1;

export const NO_CATEGORY = "Non classé";
export const categoryOf = (service: { category?: string | null }): string => (service.category || "").trim() || NO_CATEGORY;

/** Ce qu'il faut savoir d'un service, ou d'un article du stock, pour lui donner son icône. */
type Categorised = { category?: string | null; trackStock?: number | boolean | null };

/** Mots reconnus dans le nom de la catégorie : les catégories proposées, et celles que l'entreprise ajoute. */
const CATEGORY_ICONS: ReadonlyArray<readonly [RegExp, LucideIcon]> = [
  [/fourniture|equipement|materiel|article|piece/, Package],
  [/maintenance|support|reparation|depannage/, Wrench],
  [/conseil|expertise|audit|etude/, Lightbulb],
  [/formation|coaching/, GraduationCap],
  [/developpement|informatique|logiciel|internet/, CodeXml],
  [/design|communication|marketing|impression/, Palette],
  [/logistique|transport|livraison/, Truck],
  [/btp|travaux|chantier|construction|installation/, HardHat],
  [/securite|incendie|surveillance|gardiennage/, ShieldCheck],
  [/nettoyage|entretien/, Sparkles],
];

export function categoryIcon(service: Categorised): LucideIcon {
  const name = normalizeText(service.category);
  const known = CATEGORY_ICONS.find(([words]) => words.test(name));
  return known ? known[1] : Number(service.trackStock) === 1 ? Package : Briefcase;
}

/** Icône et couleur de la catégorie : les services d'une même catégorie se reconnaissent dans toutes les listes. */
export function ServiceIcon({ service, className }: { service: Categorised; className?: string }) {
  const Icon = categoryIcon(service);
  return (
    <InitialsAvatar name={categoryOf(service)} className={className}>
      <Icon />
    </InitialsAvatar>
  );
}
