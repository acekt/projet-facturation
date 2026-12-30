import { Permissions, type AppRole } from "@/lib/permissions";

export const ROLE_LABELS = { user: "Opérateur", admin: "Administrateur" } as const;
export const roleLabel = (role: AppRole) => (role === "admin" ? ROLE_LABELS.admin : ROLE_LABELS.user);

/**
 * Ce que chaque rôle permet, dit avec les mots de l'écran (ADR-0109). La réponse vient de la table des droits
 * (`lib/permissions.ts`) : si une règle change, la bulle et le formulaire changent avec elle.
 */
export const ROLE_RIGHTS: ReadonlyArray<{ label: string; allows: (role: AppRole) => boolean }> = [
  { label: "Créer devis et factures, encaisser", allows: (role) => Permissions.createInvoice(role) && Permissions.recordPayment(role) },
  { label: "Clients, stock et livre des comptes", allows: (role) => Permissions.manageClients(role) && Permissions.recordStockMovement(role) && Permissions.createLedgerEntry(role) },
  { label: "Modifier les documents des autres", allows: (role) => Permissions.editDraftInvoice(role, false) && Permissions.manageOwnQuote(role, false) },
  { label: "Catalogue et prix", allows: Permissions.manageCatalog },
  { label: "Annuler une facture, rembourser un avoir", allows: (role) => Permissions.cancelIssuedInvoice(role) && Permissions.refundCreditNote(role) },
  { label: "Comptes, paramètres et journal d'audit", allows: (role) => Permissions.manageUsers(role) && Permissions.manageCompanySettings(role) && Permissions.viewAuditLog(role) },
  { label: "Copilot", allows: Permissions.useCopilot },
];
