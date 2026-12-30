/** Nombres en lettres et énumérations : écrits une seule fois, pour le poste et pour le Hub. */
export { capitalize, countInWords, listInWords, ofName } from "@workspace/ui/lib/french";

/** Accord d'un nom : « facture » + plural(3). */
export const plural = (count: number) => (count > 1 ? "s" : "");
