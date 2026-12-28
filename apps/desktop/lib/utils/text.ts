/**
 * Recherche et tri de texte communs aux listes (ADR-0106) : « detecteur » trouve « Détecteur », et « Client 2 »
 * est classé avant « Client 10 ».
 */
const collator = new Intl.Collator("fr", { sensitivity: "base", numeric: true });

export function compareText(a: string | null | undefined, b: string | null | undefined): number {
  return collator.compare(a || "", b || "");
}

export function normalizeText(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/** Vrai si la recherche est vide ou contenue dans l'un des champs, sans tenir compte des accents ni de la casse. */
export function matchesSearch(query: string, ...fields: Array<string | null | undefined>): boolean {
  const q = normalizeText(query);
  return q === "" || fields.some((field) => normalizeText(field).includes(q));
}

/** Même règle pour un numéro de téléphone, en ignorant les espaces et la ponctuation (« 074000000 » = « 074 00 00 00 »). */
export function matchesPhone(query: string, phone: string | null | undefined): boolean {
  const digits = query.replace(/\D/g, "");
  return digits.length >= 3 && /^[+\d\s().-]+$/.test(query.trim()) && String(phone ?? "").replace(/\D/g, "").includes(digits);
}
