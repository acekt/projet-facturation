/**
 * Table UNIQUE des droits métier, lue par l'interface ET par les actions serveur (mission 09, lot 4, constat C8 ;
 * étendue à l'ensemble des droits par le lot L3, ADR-0100).
 * Auparavant, l'écran et le serveur décidaient chacun de leur côté : l'écran proposait des actions que le
 * serveur refusait ensuite. Toute règle de droit s'écrit ici, une seule fois.
 *
 * Rôles : 'admin' (administrateur) et 'user' (opérateur). Le rôle passé ici est celui relu en base par
 * `getSession` (lot L2, ADR-0099), jamais celui du cookie.
 * Trois formes de règle :
 *  - adminOnly       : administrateur seulement ;
 *  - staff           : tout membre de l'équipe (administrateur ou opérateur) ;
 *  - staffOnOwn      : administrateur, ou opérateur AUTEUR de la ressource (`isOwner` calculé côté serveur).
 * Décisions de l'utilisateur :
 *  - 2026-11-20 : l'opérateur gère le stock et le livre, l'auteur est tracé (ADR-0090) ;
 *  - 2026-11-24 : remboursement d'un avoir réservé à l'administrateur (ADR-0093) ;
 *  - 2026-11-24 : tout opérateur encaisse n'importe quelle facture émise ; l'opérateur supprime ses propres brouillons ;
 *  - 2026-11-24 (lot 5) : l'équipe VOIT tous les documents de l'organisation, mais n'AGIT que sur les siens ;
 *  - 2026-12-03 : modèle à deux rôles validé ; aucun secret lisible ; listes personnalisables réservées à
 *    l'administrateur (option recommandée BD-01, appliquée le 2026-12-04) ;
 *  - 2026-12-05 : Copilot IA réservé à l'administrateur jusqu'à la validation de BD-02 (orientation provisoire).
 */
export type AppRole = 'admin' | 'user' | string | null | undefined;

// Comparaison STRICTE : un rôle vide, NULL, inconnu ou hérité (`operator`, `operateur`, `super_admin`…), ou une
// variante de casse (`Admin`), n'est reconnu ni comme administrateur ni comme opérateur. Aucun droit implicite (E1).
const isAdmin = (role: AppRole) => role === 'admin';
const isStaff = (role: AppRole) => role === 'admin' || role === 'user';
const staffOnOwn = (role: AppRole, isOwner: boolean) => isAdmin(role) || (isStaff(role) && isOwner);

/**
 * Portée de la règle « administrateur, ou auteur » appliquée DANS LES REQUÊTES (E2) :
 *  - `all`  : administrateur, toutes les lignes de l'organisation ;
 *  - `own`  : opérateur, les seules lignes dont il est l'auteur (`created_by` = son identifiant) ;
 *  - `none` : rôle non reconnu, ou identifiant absent : aucune ligne.
 * Un auteur absent de la table des utilisateurs n'est jamais rattaché à un autre compte : seule l'égalité stricte
 * avec l'identifiant de la session compte (données historiques préservées, BD-10).
 */
export type OwnershipScope = { kind: 'all' } | { kind: 'own'; userId: string } | { kind: 'none' };

export function ownershipScope(role: AppRole, userId: unknown): OwnershipScope {
  if (isAdmin(role)) return { kind: 'all' };
  if (isStaff(role) && typeof userId === 'string' && userId.trim() !== '') return { kind: 'own', userId };
  return { kind: 'none' };
}

/** Rôle reconnu par l'application (`admin` ou `user`). Tout autre valeur n'a aucun droit (E1). */
export function isRecognizedRole(role: AppRole): boolean {
  return isStaff(role);
}

/** Vrai si la session est l'auteur du document : égalité stricte, jamais vrai pour un identifiant vide. */
export function isDocumentOwner(createdBy: unknown, userId: unknown): boolean {
  return typeof userId === 'string' && userId.trim() !== '' && createdBy === userId;
}

export const Permissions = {
  // ── Administration de l'entreprise ────────────────────────────────────────────
  /** Gérer les comptes (consulter, créer, modifier, désactiver, supprimer) : administrateur. */
  manageUsers: (role: AppRole) => isAdmin(role),
  /** Consulter et exporter le journal d'audit : administrateur. */
  viewAuditLog: (role: AppRole) => isAdmin(role),
  /** Consulter les paramètres de l'entreprise (sans aucun secret, SEC-06) : toute l'équipe. */
  viewCompanySettings: (role: AppRole) => isStaff(role),
  /** Modifier les paramètres de l'entreprise : administrateur. */
  manageCompanySettings: (role: AppRole) => isAdmin(role),
  /** Saisir, remplacer et tester la configuration SMTP (mot de passe en écriture seule) : administrateur. */
  configureSmtp: (role: AppRole) => isAdmin(role),
  /** Activer ou désactiver la synchronisation Cloud du poste : administrateur. */
  manageCloudPreference: (role: AppRole) => isAdmin(role),
  /** Gérer les listes personnalisables (modes de paiement, motifs d'avoir, catégories, unités) : administrateur. */
  manageCustomOptions: (role: AppRole) => isAdmin(role),

  // ── Référentiels ──────────────────────────────────────────────────────────────
  /** Consulter les documents et référentiels de l'organisation (ADR-0097) : toute l'équipe. */
  viewTeamDocuments: (role: AppRole) => isStaff(role),
  /** Créer et modifier un client : toute l'équipe. */
  manageClients: (role: AppRole) => isStaff(role),
  /** Supprimer un client : administrateur. */
  deleteClient: (role: AppRole) => isAdmin(role),
  /** Créer, modifier ou supprimer un article ou une prestation du catalogue : administrateur. */
  manageCatalog: (role: AppRole) => isAdmin(role),
  /** Enregistrer un mouvement de stock manuel (auteur tracé) : toute l'équipe (ADR-0090). */
  recordStockMovement: (role: AppRole) => isStaff(role),

  // ── Cycle commercial ──────────────────────────────────────────────────────────
  /** Créer un devis : toute l'équipe. */
  createQuote: (role: AppRole) => isStaff(role),
  /** Modifier, convertir, marquer envoyé ou refusé un devis : l'administrateur, ou l'auteur du devis. */
  manageOwnQuote: (role: AppRole, isOwner: boolean) => staffOnOwn(role, isOwner),
  /** Supprimer un devis : administrateur. */
  deleteQuote: (role: AppRole) => isAdmin(role),
  /** Créer et émettre une facture : toute l'équipe. */
  createInvoice: (role: AppRole) => isStaff(role),
  /**
   * Modifier un brouillon de facture : l'administrateur, ou l'auteur du brouillon.
   * Règle déjà appliquée par le dépôt (lot 5, 2026-11-24), nommée ici par E1 sans changement de comportement.
   */
  editDraftInvoice: (role: AppRole, isOwner: boolean) => staffOnOwn(role, isOwner),
  /** Supprimer un brouillon de facture : l'administrateur, ou l'auteur du brouillon. */
  deleteDraftInvoice: (role: AppRole, isOwner: boolean) => staffOnOwn(role, isOwner),
  /** Annuler une facture émise (avoir d'annulation) : acte comptable réservé à l'administrateur. */
  cancelIssuedInvoice: (role: AppRole) => isAdmin(role),
  /** Encaisser une facture émise : tout membre de l'équipe, quel que soit l'auteur de la facture. */
  recordPayment: (role: AppRole) => isStaff(role),
  /** Annuler un paiement enregistré par erreur (motif obligatoire) : administrateur. */
  cancelPayment: (role: AppRole) => isAdmin(role),
  /** Émettre un avoir sur une facture : l'administrateur, ou l'auteur de la facture (mission 09, lot 5). */
  issueCreditNote: (role: AppRole, isOwner: boolean) => staffOnOwn(role, isOwner),
  /** Supprimer un avoir : administrateur. */
  deleteCreditNote: (role: AppRole) => isAdmin(role),
  /** Rembourser un avoir (sortie de caisse) : administrateur. */
  refundCreditNote: (role: AppRole) => isAdmin(role),

  // ── Livre des comptes ─────────────────────────────────────────────────────────
  /** Saisir une écriture manuelle au livre : toute l'équipe (ADR-0090). */
  createLedgerEntry: (role: AppRole) => isStaff(role),
  /**
   * Supprimer une écriture MANUELLE : l'administrateur, ou l'auteur de l'écriture (ADR-0090).
   * Règle transitoire : la décision BD-03 prévoit de la remplacer par une contre-passation tracée.
   */
  deleteManualLedgerEntry: (role: AppRole, isOwner: boolean) => staffOnOwn(role, isOwner),

  // ── Outils ────────────────────────────────────────────────────────────────────
  /** Partager et envoyer un document : toute l'équipe. */
  shareDocument: (role: AppRole) => isStaff(role),
  /**
   * Lancer un cycle de synchronisation Cloud : toute l'équipe (comportement existant pour les deux rôles, nommé par
   * E1 ; seuls les rôles non reconnus sont désormais refusés). Activer ou couper la synchronisation reste
   * `manageCloudPreference` (administrateur).
   */
  runCloudSync: (role: AppRole) => isStaff(role),
  /**
   * Consulter les problèmes de synchronisation (échecs d'envoi, conflits de numérotation) et lever la quarantaine
   * d'une ligne : administrateur seulement (2026-12-06, complément P3 de l'ADR-0098). Aucun document n'est modifié.
   */
  manageSyncIssues: (role: AppRole) => isAdmin(role),
  /**
   * Utiliser le Copilot IA : administrateur seulement, à titre provisoire jusqu'à la validation de BD-02
   * (orientation de l'utilisateur, 2026-12-05). Le Copilot transmet au fournisseur d'IA un instantané de toute
   * l'organisation (performances par collaborateur, dépenses et leurs auteurs, coordonnées des clients) : il n'est
   * plus servi à l'opérateur tant que le périmètre des données envoyées n'est pas décidé.
   */
  useCopilot: (role: AppRole) => isAdmin(role),
  /**
   * Restaurer une sauvegarde du poste (ADR-0105, lot D) : administrateur seulement. La base courante est
   * sauvegardée puis mise de côté, jamais supprimée.
   */
  restoreBackup: (role: AppRole) => isAdmin(role),
} as const;

/** Longueur minimale du motif d'annulation d'un paiement. */
export const PAYMENT_CANCEL_REASON_MIN_LENGTH = 5;
