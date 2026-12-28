/**
 * Lecture complète d'une table (ADR-0106). PostgREST rend au plus 1 000 lignes par requête, sans erreur : au-delà,
 * les totaux du Hub étaient faux. Chaque appel trie sur la clé primaire puis lit toutes les pages.
 */
export const PAGE_SIZE = 1000;
const PARALLEL_PAGES = 4;

interface Page<T> {
  data: T[] | null;
  error: { message: string } | null;
  count?: number | null;
}

/** Une erreur de lecture doit s'afficher (écran d'erreur), jamais devenir un « 0 » ou une liste vide. */
export function unwrap<T>(label: string, result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(`Lecture impossible (${label}) : ${result.error.message}`);
  return result.data as T;
}

/**
 * `page(from, to, count)` construit la requête d'une page : `.select(colonnes, count).order(clé).range(from, to)`.
 * Le nombre total n'est demandé qu'une fois ; les pages suivantes sont lues par groupes de 4.
 */
export async function fetchAll<T>(
  label: string,
  page: (from: number, to: number, count?: { count: "exact" }) => PromiseLike<Page<any>>,
): Promise<T[]> {
  const first = await page(0, PAGE_SIZE - 1, { count: "exact" });
  const rows: T[] = [...(unwrap(label, first) || [])];
  // Le serveur peut rendre des pages plus petites que demandé (réglage « max rows ») : on avance de ce qu'il rend.
  const step = rows.length;
  if (step === 0) return rows;

  if (typeof first.count === "number") {
    for (let from = step; from < first.count; from += step * PARALLEL_PAGES) {
      const starts = Array.from({ length: PARALLEL_PAGES }, (_, i) => from + i * step).filter((s) => s < first.count!);
      const pages = await Promise.all(starts.map((s) => page(s, s + step - 1)));
      for (const p of pages) rows.push(...(unwrap(label, p) || []));
    }
    return rows;
  }
  while (rows.length % PAGE_SIZE === 0) {
    const next: T[] = unwrap(label, await page(rows.length, rows.length + PAGE_SIZE - 1)) || [];
    if (next.length === 0) break;
    rows.push(...next);
  }
  return rows;
}
