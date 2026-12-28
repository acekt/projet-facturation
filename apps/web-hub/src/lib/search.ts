const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Recherche du Hub, sans accents ni majuscules : chaque mot saisi doit se trouver dans l'un des champs. */
export function matchesSearch(fields: Array<string | null | undefined>, query: string): boolean {
  const haystack = fold(fields.filter(Boolean).join(" "));
  return fold(query).split(/\s+/).filter(Boolean).every((word) => haystack.includes(word));
}
