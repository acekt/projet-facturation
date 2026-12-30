import type { Invoice, Quote } from "@/lib/store";
import type { UserResponse } from "@/lib/types/api";
import { capitalize, countInWords, plural } from "@/lib/utils/french";

/** Un compte est actif s'il peut se connecter. Accepte les deux formes reçues : `is_active` 0/1 et `isActive`. */
export function isUserActive(user: UserResponse & { isActive?: unknown }): boolean {
  if (user.deletedAt) return false;
  if (user.isActive !== undefined && user.isActive !== null) return [true, 1, "1", "ACTIF"].includes(user.isActive as never);
  if (user.is_active !== undefined && user.is_active !== null) return Number(user.is_active) === 1;
  return user.role === "admin";
}

export interface UserActivity {
  invoices: number;
  quotes: number;
}

/** Factures et devis créés par chaque compte pendant l'année donnée (« 2026 »), brouillons compris. */
export function buildUserActivity(invoices: Invoice[] = [], quotes: Quote[] = [], year: string): Map<string, UserActivity> {
  const activity = new Map<string, UserActivity>();
  const count = (documents: Array<{ created_by?: string | null; date?: string; deletedAt?: string | null }>, key: keyof UserActivity) => {
    for (const document of documents) {
      if (!document.created_by || document.deletedAt || !String(document.date ?? "").startsWith(year)) continue;
      const known = activity.get(document.created_by) ?? { invoices: 0, quotes: 0 };
      known[key] += 1;
      activity.set(document.created_by, known);
    }
  };
  count(invoices, "invoices");
  count(quotes, "quotes");
  return activity;
}

/** « Trois personnes ont accès à Facturier, dont un administrateur. Un compte est désactivé. » */
export function usersHeadline({ active, admins, inactive }: { active: number; /** Administrateurs parmi les comptes actifs. */ admins: number; inactive: number }): string {
  if (active === 0) return "Les personnes qui utilisent Facturier s'afficheront ici.";
  const access =
    active === 1
      ? "Une seule personne a accès à Facturier."
      : `${capitalize(countInWords(active))} personnes ont accès à Facturier${admins > 0 ? `, dont ${countInWords(admins, "m")} administrateur${plural(admins)}` : ""}.`;
  if (inactive === 0) return access;
  return `${access} ${capitalize(countInWords(inactive, "m"))} compte${plural(inactive)} ${inactive > 1 ? "sont désactivés" : "est désactivé"}.`;
}
