/**
 * Paramètre d'adresse ajouté par le middleware quand la base n'a pas pu dire si le compte est administrateur. Il ne change
 * que le texte de l'écran 403 : l'accès reste fermé dans les deux cas.
 */
export const UNREADABLE_RIGHTS = { name: "cause", value: "verification" } as const;
