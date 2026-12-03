/**
 * OUTIL D'AUDIT — Mission 05. Mesures statistiques (percentiles au rang le plus proche).
 */
export interface Stats {
  n: number;
  echecs: number;
  moyenne_ms: number;
  p50_ms: number;
  p90_ms: number;
  p95_ms: number;
  p99_ms: number;
  min_ms: number;
  max_ms: number;
  debit_ops_s: number;
  cpu_user_ms: number;
  cpu_system_ms: number;
  heap_delta_mo: number;
  rss_fin_mo: number;
}

export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

const r = (x: number, d = 3) => Number(x.toFixed(d));

export function summarize(samples: number[], wallMs: number, failures: number, cpu: NodeJS.CpuUsage, heapDeltaBytes: number): Stats {
  const s = [...samples].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / (s.length || 1);
  return {
    n: s.length,
    echecs: failures,
    moyenne_ms: r(mean),
    p50_ms: r(percentile(s, 50)),
    p90_ms: r(percentile(s, 90)),
    p95_ms: r(percentile(s, 95)),
    p99_ms: r(percentile(s, 99)),
    min_ms: r(s[0] ?? NaN),
    max_ms: r(s[s.length - 1] ?? NaN),
    debit_ops_s: r((s.length / wallMs) * 1000, 1),
    cpu_user_ms: r(cpu.user / 1000, 1),
    cpu_system_ms: r(cpu.system / 1000, 1),
    heap_delta_mo: r(heapDeltaBytes / 1024 / 1024, 2),
    rss_fin_mo: r(process.memoryUsage().rss / 1024 / 1024, 1),
  };
}

/**
 * Exécute `fn` séquentiellement (`iterations` fois, après `warmup` itérations non comptées).
 * Une itération « échoue » si `fn` lève une exception ou si `isFailure(résultat)` est vrai.
 */
export async function measure<T>(
  fn: (i: number) => Promise<T> | T,
  opts: { iterations: number; warmup?: number; isFailure?: (res: T) => boolean } = { iterations: 50 }
): Promise<{ stats: Stats; last: T | undefined }> {
  const warmup = opts.warmup ?? Math.min(5, Math.ceil(opts.iterations / 10));
  let last: T | undefined;
  for (let i = 0; i < warmup; i++) last = await fn(-1 - i);
  if (global.gc) global.gc();
  const heap0 = process.memoryUsage().heapUsed;
  const cpu0 = process.cpuUsage();
  const samples: number[] = [];
  let failures = 0;
  const wall0 = performance.now();
  for (let i = 0; i < opts.iterations; i++) {
    const t0 = performance.now();
    try {
      last = await fn(i);
      if (opts.isFailure && opts.isFailure(last)) failures++;
    } catch {
      failures++;
    }
    samples.push(performance.now() - t0);
  }
  const wall = performance.now() - wall0;
  const cpu = process.cpuUsage(cpu0);
  return { stats: summarize(samples, wall, failures, cpu, process.memoryUsage().heapUsed - heap0), last };
}

/** Taille JSON (octets UTF-8) — approximation de la charge sérialisée envoyée au renderer. */
export function jsonBytes(value: unknown): number {
  return Buffer.byteLength(JSON.stringify(value) ?? '', 'utf8');
}

/** Générateur pseudo-aléatoire déterministe (mulberry32) : volumes reproductibles. */
export function prng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(arr: readonly T[]): T => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
  };
}
