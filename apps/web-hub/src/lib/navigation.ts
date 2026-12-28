import { BellRing, Building2, CreditCard, Laptop, LayoutDashboard, ScrollText, Settings, TrendingUp, Wallet } from "lucide-react";

/**
 * Rubriques du Hub (ADR-0106) : un seul nom par rubrique, repris par le menu, le menu mobile, le fil d'Ariane, la
 * recherche et le titre de la page. La même page s'appelait « Tenants & Clients », « Tenants & Entreprises » ou
 * « Entreprises Clientes (Tenants) » selon l'endroit.
 */
export const HUB_SECTIONS = [
  { href: "/admin", title: "Centre de contrôle", description: "Indicateurs du jour, tendances et derniers postes vus", icon: LayoutDashboard },
  { href: "/admin/tenants", title: "Entreprises", description: "Entreprises clientes, statut, formule et suspension", icon: Building2 },
  { href: "/admin/sync", title: "Postes et synchronisation", description: "Postes installés, synchronisations et erreurs en direct", icon: Laptop },
  { href: "/admin/finance", title: "Finance", description: "Montants facturés, encaissés et restant dus", icon: Wallet },
  { href: "/admin/adoption", title: "Adoption", description: "Parcours de démarrage et score de santé des entreprises", icon: TrendingUp },
  { href: "/admin/licences", title: "Formules et licences", description: "Catalogue des formules, quotas et échéances", icon: CreditCard },
  { href: "/admin/announcements", title: "Annonces et alertes", description: "Messages envoyés aux postes et alertes de supervision", icon: BellRing },
  { href: "/admin/security", title: "Journal d'audit", description: "Actions des super-administrateurs, avec motif et date", icon: ScrollText },
  { href: "/admin/settings", title: "Paramètres", description: "État de la configuration du serveur", icon: Settings },
] as const;

export function isActiveSection(href: string, pathname: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}
