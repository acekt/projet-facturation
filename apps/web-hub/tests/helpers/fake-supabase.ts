import { vi } from "vitest";

type Row = Record<string, any>;
type RpcHandler = (args: any) => { data: unknown; error: { code?: string; message: string } | null };

/**
 * Faux client Supabase en mémoire : les filtres, le tri, la pagination et les écritures sont vraiment appliqués, avec le
 * plafond de 1 000 lignes de PostgREST. Un filtre sur une relation (« profiles.is_active ») est ignoré : la relation est
 * fournie telle quelle dans les lignes.
 */
export function createFakeSupabase(tables: Record<string, Row[]>, rpc: Record<string, RpcHandler> = {}) {
  const writes: Array<{ table: string; type: "insert" | "update" | "delete"; payload?: Row; rows: Row[] }> = [];
  /** Tables dont les modifications sont refusées en silence, comme par une règle d'accès (RLS). */
  const denied = new Set<string>();
  const failures = new Map<string, { code?: string; message: string }>();
  let sequence = 0;

  const from = (table: string) => {
    const filters: Array<(r: Row) => boolean> = [];
    const sorts: Array<{ column: string; ascending: boolean }> = [];
    let operation: { type: "select" | "insert" | "update" | "delete"; payload?: any } = { type: "select" };
    let window: [number, number] | null = null;
    let limit = 1000;
    let single: "one" | "maybe" | null = null;
    let returning = false;
    let wantsCount = false;
    let head = false;

    const compare = (column: string, test: (v: any) => boolean) => {
      if (!column.includes(".")) filters.push((r) => test(r[column] ?? null));
      return chain;
    };
    const run = () => {
      const failure = failures.get(table);
      if (failure) return { data: null, error: failure, count: null };
      const all = (tables[table] ??= []);
      let rows: Row[];
      if (operation.type === "insert") {
        rows = [operation.payload].flat().map((p: Row) => ({ id: `${table}-${++sequence}`, ...p }));
        all.push(...rows);
        writes.push({ table, type: "insert", payload: operation.payload, rows });
      } else {
        rows = all.filter((r) => filters.every((f) => f(r)));
        if (operation.type === "update") {
          rows = denied.has(table) ? [] : rows;
          rows.forEach((r) => Object.assign(r, operation.payload));
          writes.push({ table, type: "update", payload: operation.payload, rows });
        } else if (operation.type === "delete") {
          tables[table] = all.filter((r) => !rows.includes(r));
          writes.push({ table, type: "delete", rows });
        }
      }
      if (operation.type !== "select" && !returning) return { data: null, error: null, count: null };
      const count = rows.length;
      for (const { column, ascending } of [...sorts].reverse()) {
        rows = [...rows].sort((a, b) => {
          const [x, y] = [a[column] ?? "", b[column] ?? ""];
          return (x < y ? -1 : x > y ? 1 : 0) * (ascending ? 1 : -1);
        });
      }
      rows = window ? rows.slice(window[0], Math.min(window[1] + 1, window[0] + 1000)) : rows.slice(0, limit);
      if (single) {
        if (rows.length === 1 || (single === "maybe" && rows.length === 0)) return { data: rows[0] ?? null, error: null };
        return { data: null, error: { code: "PGRST116", message: "JSON object requested, multiple (or no) rows returned" } };
      }
      return { data: head ? null : rows, error: null, count: wantsCount ? count : null };
    };

    const chain: any = {
      select: (_columns?: string, options?: { count?: string; head?: boolean }) => {
        returning = true;
        wantsCount = !!options?.count;
        head = !!options?.head;
        return chain;
      },
      insert: (payload: any) => ((operation = { type: "insert", payload }), chain),
      update: (payload: any) => ((operation = { type: "update", payload }), chain),
      delete: () => ((operation = { type: "delete" }), chain),
      eq: (c: string, v: any) => compare(c, (x) => x === v),
      neq: (c: string, v: any) => compare(c, (x) => x !== null && x !== v),
      gt: (c: string, v: any) => compare(c, (x) => x !== null && x > v),
      gte: (c: string, v: any) => compare(c, (x) => x !== null && x >= v),
      lt: (c: string, v: any) => compare(c, (x) => x !== null && x < v),
      lte: (c: string, v: any) => compare(c, (x) => x !== null && x <= v),
      in: (c: string, v: any[]) => compare(c, (x) => v.includes(x)),
      is: (c: string, v: any) => compare(c, (x) => x === v),
      ilike: (c: string, pattern: string) => {
        const source = pattern.replace(/[.*+?^${}()|[\]]/g, "\\$&").replace(/\\([%_])|%|_/g, (m, escaped) => escaped ?? (m === "%" ? ".*" : "."));
        return compare(c, (x) => new RegExp(`^${source}$`, "i").test(String(x)));
      },
      or: (expression: string) => {
        const parts = expression.split(",").map((p) => p.split(".eq."));
        filters.push((r) => parts.some(([c, v]) => String(r[c]) === v));
        return chain;
      },
      order: (column: string, options?: { ascending?: boolean }) => (sorts.push({ column, ascending: options?.ascending !== false }), chain),
      limit: (n: number) => ((limit = Math.min(n, 1000)), chain),
      range: (a: number, b: number) => ((window = [a, b]), chain),
      single: () => ((single = "one"), chain),
      maybeSingle: () => ((single = "maybe"), chain),
      then: (resolve: any, reject: any) => Promise.resolve().then(run).then(resolve, reject),
    };
    return chain;
  };

  return {
    tables,
    writes,
    denied,
    failures,
    client: {
      from: vi.fn(from),
      rpc: vi.fn(async (name: string, args?: any) => rpc[name]?.(args) ?? { data: 0, error: null }),
    },
  };
}
