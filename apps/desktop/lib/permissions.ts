/**
 * Table UNIQUE des droits métier, lue par l'interface ET par les actions serveur (mission 09, lot 4, constat C8).
 * Auparavant, l'écran et le serveur décidaient chacun de leur côté : l'écran proposait des actions que le
 * serveur refusait ensuite. Toute règle de droit s'écrit ici, une seule fois.
 *
 * Rôles : 'admin' (administrateur) et 'user' (opérateur).
 * Décisions de l'utilisateur :
 *  - 2026-11-24 : remboursement d'un avoir réservé à l'administrateur (ADR-0093) ;
 *  - 2026-11-24 : tout opérateur encaisse n'importe quelle facture émise ; l'opérateur supprime ses propres brouillons ;
 *  - 2026-11-24 (lot 5) : l'équipe VOIT tous les documents de l'organisation, mais n'AGIT que sur les siens.
 */
export type AppRole = 'admin' | 'user' | string | null | undefined;

const isAdmin = (role: AppRole) => role === 'admin';
const isStaff = (role: AppRole) => role === 'admin' || role === 'user';

export const Permissions = {
  /** Supprimer un brouillon de facture : l'administrateur, ou l'auteur du brouillon. */
  deleteDraftInvoice: (role: AppRole, isOwner: boolean) => isAdmin(role) || (isStaff(role) && isOwner),
  /** Annuler une facture émise (avoir d'annulation) : acte comptable réservé à l'administrateur. */
  cancelIssuedInvoice: (role: AppRole) => isAdmin(role),
  /** Encaisser une facture émise : tout membre de l'équipe, quel que soit l'auteur de la facture. */
  recordPayment: (role: AppRole) => isStaff(role),
  /** Annuler un paiement enregistré par erreur (motif obligatoire) : administrateur. */
  cancelPayment: (role: AppRole) => isAdmin(role),
  /** Émettre un avoir sur une facture : l'administrateur, ou l'auteur de la facture (mission 09, lot 5). */
  issueCreditNote: (role: AppRole, isOwner: boolean) => isAdmin(role) || (isStaff(role) && isOwner),
  /** Modifier, convertir, marquer envoyé ou refusé un devis : l'administrateur, ou l'auteur du devis. */
  manageOwnQuote: (role: AppRole, isOwner: boolean) => isAdmin(role) || (isStaff(role) && isOwner),
  /** Rembourser un avoir (sortie de caisse) : administrateur. */
  refundCreditNote: (role: AppRole) => isAdmin(role),
  /** Créer, modifier ou supprimer un article ou une prestation du catalogue : administrateur. */
  manageCatalog: (role: AppRole) => isAdmin(role),
} as const;

/** Longueur minimale du motif d'annulation d'un paiement. */
export const PAYMENT_CANCEL_REASON_MIN_LENGTH = 5;
