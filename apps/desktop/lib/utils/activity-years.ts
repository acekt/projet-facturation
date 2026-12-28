import { getLocalTodayIso } from "@/lib/utils";

/**
 * Années proposées dans les filtres (documents, tableau de bord, recherche, export) : de la plus ancienne année
 * trouvée dans les données jusqu'à l'année en cours, sans trou, la plus récente d'abord (ADR-0106).
 * Les listes étaient écrites en dur (2023 à 2026) : au 1er janvier 2027, l'année en cours n'y aurait pas figuré.
 */
export function listActivityYears(
  dates: Iterable<string | null | undefined>,
  todayIso: string = getLocalTodayIso()
): string[] {
  const current = Number(todayIso.slice(0, 4));
  let min = current;
  let max = current;
  for (const value of dates) {
    const match = /^(\d{4})-\d{2}/.exec(value ?? "");
    if (!match) continue;
    const year = Number(match[1]);
    // Une date mal saisie (0202, 9999) ne doit pas produire des centaines d'années dans la liste.
    if (year < 2000 || year > current + 5) continue;
    if (year < min) min = year;
    if (year > max) max = year;
  }
  return Array.from({ length: max - min + 1 }, (_, i) => String(max - i));
}
