export const ROLES = {
  ADMIN: 'admin',
  USER: 'user',
  OPERATOR: 'operator',
} as const;

export const QUOTE_STATUS = {
  EN_ATTENTE: 'EN_ATTENTE',
  CONVERTI: 'CONVERTI',
  ENVOYE: 'ENVOYE',
  REFUSE: 'REFUSE',
  /** Valeur héritée, ramenée à EXPIRED par la migration 0014 ; conservée pour les composants partagés. */
  EXPIRE: 'EXPIRE',
  /** Statut effectif calculé (lib/utils/quote-validity.ts) ; jamais enregistré par l'application. */
  EXPIRED: 'EXPIRED',
} as const;

export const INVOICE_STATUS = {
  PAID: 'PAID',
  UNPAID: 'UNPAID',
  PARTIALLY_PAID: 'PARTIALLY_PAID',
  // Mission 09, lot 2 : une seule écriture du statut « annulée », celle du calcul du statut (invoice-logic).
  CANCELLED: 'CANCELLED',
  /** Le retard se CALCULE à partir de l'échéance (dueDate) ; il n'est plus enregistré (migration 0014). */
  OVERDUE: 'OVERDUE',
  DRAFT: 'draft',
  PENDING: 'pending',
} as const;

export const CLIENT_STATUS = {
  ACTIVE: 'active',
  INACTIVE: 'inactive',
} as const;

export const PAYMENT_METHODS = {
  CASH: 'cash',
  VIREMENT: 'virement',
  AIRTEL: 'airtel',
  MOOV: 'moov',
} as const;
