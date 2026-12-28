/**
 * Affichage des numéros de document (ADR-0106). Une seule règle pour les listes, l'aperçu A4, les notifications,
 * la recherche, le journal et les noms de fichier. Avant, six copies de cette règle coexistaient, et certaines
 * retiraient aussi une année finale (« FAC-012-2026 » devenait « FAC-012 »).
 */
// Le suffixe ne se retire qu'après un numéro complet : « …/2026-E8EA », « FAC-2026-004-9B3F ». Dans « FAC-2026-0001 »,
// la fin est le numéro lui-même ; il s'affichait « FAC-2026 » dans l'historique et les messages envoyés aux clients.
const TECHNICAL_SUFFIX = /((?:\/\d{3,4}|-\d{4}[-/]\d{1,6}))-(?!(?:19|20)\d{2}(?![0-9A-F]))[0-9A-F]{4}(?:[0-9A-F]{4})?(?=$|[\s.,;:()»])/gi;

/** Retire le suffixe technique éventuel (« DEV-101/GM/2026-E8EA » → « DEV-101/GM/2026 »), aussi au milieu d'une phrase. */
export function stripTechnicalSuffix(text: string | null | undefined): string {
  return String(text ?? "").trim().replace(TECHNICAL_SUFFIX, "$1");
}

/** Numéro à afficher : jamais vide (un brouillon peut ne pas encore avoir de numéro). */
export function displayDocumentNumber(number: string | null | undefined): string {
  return stripTechnicalSuffix(number) || "Sans numéro";
}
