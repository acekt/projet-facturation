/** Choix communs à tous les écrans du Hub : la prolongation proposait 15/30/90/365 jours ici et 30/90/180/365 là. */
export const EXTENSION_DAYS = [30, 90, 180, 365] as const;
/** Motif obligatoire des actions tracées, et motif plus précis exigé pour ouvrir un accès support. */
export const MIN_REASON = 5;
export const MIN_SUPPORT_REASON = 10;
/** Durée d'essai de la formule « Essai Gratuit » (code `free_trial`). */
export const TRIAL_PLAN_CODE = "free_trial";
export const TRIAL_DAYS = 14;
