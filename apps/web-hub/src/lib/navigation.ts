import { BadgeCheck, Bell, Building2, MonitorSmartphone, Radar, ScrollText, Settings, TrendingUp, Wallet, type LucideIcon } from "lucide-react";

export interface HubSection {
  href: string;
  /** Titre de la page, repris par la recherche. */
  title: string;
  /** Libellé du menu, plus court quand le titre est long. */
  menu: string;
  description: string;
  icon: LucideIcon;
  /** Un filet sépare les blocs du menu. */
  group: "suivi" | "offre" | "console";
}

/**
 * Rubriques du Hub (ADR-0106, ordre et icônes de l'ADR-0109) : un seul nom par rubrique, repris par le menu, la barre du
 * téléphone, la recherche et le titre de la page. D'abord ce qui se regarde chaque jour, puis l'offre, puis la console.
 */
export const HUB_SECTIONS: readonly HubSection[] = [
  { href: "/admin", title: "Centre de contrôle", menu: "Centre de contrôle", description: "Ce qui demande une action aujourd'hui", icon: Radar, group: "suivi" },
  { href: "/admin/tenants", title: "Entreprises", menu: "Entreprises", description: "État, formule et suspension des entreprises", icon: Building2, group: "suivi" },
  { href: "/admin/announcements", title: "Alertes et annonces", menu: "Alertes", description: "Alertes à traiter et messages affichés sur les postes", icon: Bell, group: "suivi" },
  { href: "/admin/sync", title: "Postes et synchronisation", menu: "Postes", description: "Postes installés, synchronisations et erreurs en direct", icon: MonitorSmartphone, group: "suivi" },
  { href: "/admin/finance", title: "Finance", menu: "Finance", description: "Montants facturés, encaissés et restant dus", icon: Wallet, group: "offre" },
  { href: "/admin/adoption", title: "Adoption", menu: "Adoption", description: "Parcours de démarrage et score de santé des entreprises", icon: TrendingUp, group: "offre" },
  { href: "/admin/licences", title: "Formules et licences", menu: "Formules et licences", description: "Catalogue des formules, quotas et échéances", icon: BadgeCheck, group: "offre" },
  { href: "/admin/security", title: "Journal d'audit", menu: "Journal d'audit", description: "Actions des super-administrateurs, avec motif et date", icon: ScrollText, group: "console" },
  { href: "/admin/settings", title: "Paramètres", menu: "Paramètres", description: "État de la configuration du serveur", icon: Settings, group: "console" },
];

export const HUB_GROUPS: ReadonlyArray<HubSection["group"]> = ["suivi", "offre", "console"];

export function sectionOf(href: string): HubSection {
  const section = HUB_SECTIONS.find((s) => s.href === href);
  if (!section) throw new Error(`Rubrique inconnue : ${href}`);
  return section;
}

export function isActiveSection(href: string, pathname: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

/** Pages posées sur la photo : l'accueil et la fiche d'une entreprise. La coque le sait dès le premier affichage. */
export function isPhotoPage(pathname: string): boolean {
  return pathname === "/admin" || /^\/admin\/tenants\/[^/]+$/.test(pathname);
}
