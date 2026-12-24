/**
 * Utilitaire centralisé de gestion et formatage des erreurs d'actions serveur et services.
 * Éradique l'usage de `catch (err: any)` au profit d'un typage sûr `catch (err: unknown)`.
 */
/**
 * Erreurs SQLite qui ne doivent pas atteindre l'écran telles quelles (ADR-0102). Seul le doublon de numéro de
 * document est traduit : c'est le seul que l'utilisateur peut rencontrer en émettant un document.
 */
const SQLITE_MESSAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [
    /UNIQUE constraint failed: (invoices|quotes|credit_notes)\.number/i,
    "Ce numéro de document vient d'être attribué ailleurs : réessayez, la numérotation se recale automatiquement.",
  ],
];

function translateSqliteMessage(message: string): string {
  for (const [pattern, translated] of SQLITE_MESSAGES) {
    if (pattern.test(message)) return translated;
  }
  return message;
}

export function getErrorMessage(err: unknown, fallback: string = 'Une erreur inattendue est survenue'): string {
  if (!err) {
    return fallback;
  }

  if (typeof err === 'string') {
    return err;
  }

  if (err instanceof Error) {
    return err.message ? translateSqliteMessage(err.message) : fallback;
  }

  if (typeof err === 'object' && err !== null) {
    if ('message' in err && typeof (err as { message: unknown }).message === 'string') {
      return (err as { message: string }).message;
    }
    if ('error' in err && typeof (err as { error: unknown }).error === 'string') {
      return (err as { error: string }).error;
    }
  }

  return fallback;
}

/**
 * Message à afficher à l'utilisateur pour une erreur renvoyée par une action serveur (mission 09, lot 4, C9).
 * Les messages rédigés pour l'utilisateur (« Cette facture a déjà reçu des paiements… ») sont affichés tels quels ;
 * seuls les codes techniques hérités, en anglais, sont traduits. Ne jamais remplacer un message du serveur par un
 * message générique : il contient l'explication dont l'utilisateur a besoin.
 */
const TECHNICAL_MESSAGES: ReadonlyArray<readonly [RegExp, string]> = [
  [/^unauthorized\b/i, "Session expirée ou droits insuffisants : reconnectez-vous."],
  [/^forbidden\b/i, "Action refusée : vos droits ne permettent pas cette opération."],
  [/\bnot found\b/i, "Élément introuvable : il a peut-être été supprimé entre-temps."],
];

export function toUserMessage(error: string | null | undefined, fallback: string): string {
  const message = (error || '').trim();
  if (!message) return fallback;
  for (const [pattern, translated] of TECHNICAL_MESSAGES) {
    if (pattern.test(message)) return translated;
  }
  if (/^failed to\b/i.test(message)) return fallback;
  return message;
}

/**
 * Standardise le retour d'une action serveur sous forme de résultat typé `{ success: boolean; data?: T; error?: string }`.
 */
export type ActionResult<T = void> =
  | { success: true; data: T; error?: never }
  | { success: false; data?: never; error: string };

export function actionSuccess<T>(data: T): ActionResult<T> {
  return { success: true, data };
}

export function actionFailure(err: unknown, fallback?: string): ActionResult<never> {
  return { success: false, error: getErrorMessage(err, fallback) };
}

