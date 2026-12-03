/**
 * Mission 08 — anomalie M08-001 : `instrumentation.ts` embarquait du code Node.js dans le bundle Edge.
 *
 * La preuve de fond est une compilation réelle (`next dev` / `next build`), hors de portée de Vitest.
 * Ces tests verrouillent ce qui peut l'être ici :
 *  - l'aiguillage par NEXT_RUNTIME (rien n'est chargé hors Node.js, ni pendant le build, ni sous Vitest) ;
 *  - la forme du fichier recommandée par la documentation Next 16.4 (import dans le bloc `=== 'nodejs'`) ;
 *  - le comportement déplacé dans `instrumentation-node.ts` (arrêt propre, sauvegarde quotidienne).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';

const h = vi.hoisted(() => ({
  registerNode: vi.fn(),
  runDailyBackupIfNeeded: vi.fn(async () => ({ status: 'created' as const, path: 'backup_daily_test.sqlite' })),
}));

vi.mock('@/instrumentation-node', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/instrumentation-node')>();
  return { ...actual, registerNode: h.registerNode, __actualRegisterNode: actual.registerNode };
});
vi.mock('@/lib/backup', () => ({ runDailyBackupIfNeeded: h.runDailyBackupIfNeeded }));

import { register } from '@/instrumentation';

const ENV_KEYS = ['NEXT_RUNTIME', 'NEXT_BUILD', 'NEXT_PHASE', 'VITEST'] as const;
let savedEnv: Record<string, string | undefined> = {};

beforeEach(() => {
  savedEnv = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  for (const k of ENV_KEYS) delete process.env[k];
  h.registerNode.mockClear();
  h.runDailyBackupIfNeeded.mockClear();
});

afterEach(() => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  vi.restoreAllMocks();
});

describe('instrumentation.ts — aiguillage par environnement (M08-001)', () => {
  it('ne charge rien dans l’environnement Edge', async () => {
    process.env.NEXT_RUNTIME = 'edge';
    await register();
    expect(h.registerNode).not.toHaveBeenCalled();
  });

  it('active l’instrumentation Node.js dans le serveur Node.js', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    await register();
    expect(h.registerNode).toHaveBeenCalledTimes(1);
  });

  it('ne fait rien pendant le build de production ni sous Vitest', async () => {
    process.env.NEXT_RUNTIME = 'nodejs';
    process.env.NEXT_PHASE = 'phase-production-build';
    await register();
    delete process.env.NEXT_PHASE;
    process.env.VITEST = 'true';
    await register();
    expect(h.registerNode).not.toHaveBeenCalled();
  });

  it('importe le code Node.js uniquement dans le bloc NEXT_RUNTIME === "nodejs" (forme exigée par la documentation)', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../../../instrumentation.ts'), 'utf8');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).not.toMatch(/^\s*import\s/m);
    const guard = code.indexOf("process.env.NEXT_RUNTIME === 'nodejs'");
    const dynamicImports = [...code.matchAll(/import\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => ({ spec: m[1], at: m.index ?? -1 }));
    expect(guard).toBeGreaterThan(-1);
    expect(dynamicImports).toEqual([{ spec: './instrumentation-node', at: expect.any(Number) }]);
    expect(dynamicImports[0].at).toBeGreaterThan(guard);
    expect(code).not.toMatch(/NEXT_RUNTIME\s*!==/);
  });
});

describe('instrumentation-node.ts — comportement conservé (ADR-0089)', () => {
  async function realRegisterNode(): Promise<() => void> {
    const mod = (await import('@/instrumentation-node')) as unknown as { __actualRegisterNode: () => void };
    return mod.__actualRegisterNode;
  }

  it('programme la sauvegarde quotidienne 5 s après le démarrage, sans retenir le processus', async () => {
    const registerNode = await realRegisterNode();
    let scheduled: { cb: () => void; ms: number } | null = null;
    const unref = vi.fn();
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((cb: () => void, ms?: number) => {
      scheduled = { cb, ms: ms ?? 0 };
      return { unref } as unknown as ReturnType<typeof setTimeout>;
    }) as unknown as typeof setTimeout);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);

    registerNode();
    expect(scheduled).not.toBeNull();
    expect(scheduled!.ms).toBe(5_000);
    expect(unref).toHaveBeenCalledTimes(1);

    scheduled!.cb();
    await vi.dynamicImportSettled();
    await vi.waitFor(() => expect(h.runDailyBackupIfNeeded).toHaveBeenCalledTimes(1));
  });

  it('à la demande d’Electron, fait un point de contrôle WAL, ferme la base puis termine le processus', async () => {
    const registerNode = await realRegisterNode();
    let listener: ((e: { data?: unknown }) => void) | null = null;
    const proc = process as unknown as { parentPort?: { on: (ev: string, l: (e: { data?: unknown }) => void) => void } };
    const g = globalThis as unknown as { db?: unknown };
    const savedPort = proc.parentPort;
    const savedDb = g.db;
    const fakeDb = { open: true, pragma: vi.fn(), close: vi.fn() };
    proc.parentPort = { on: (_ev, l) => { listener = l; } };
    g.db = fakeDb;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation((() => ({ unref: vi.fn() })) as unknown as typeof setTimeout);
    const exit = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as unknown as typeof process.exit);

    try {
      registerNode();
      expect(listener).not.toBeNull();

      listener!({ data: { type: 'autre-message' } });
      expect(fakeDb.close).not.toHaveBeenCalled();
      expect(exit).not.toHaveBeenCalled();

      listener!({ data: { type: 'facturier:shutdown' } });
      expect(fakeDb.pragma).toHaveBeenCalledWith('wal_checkpoint(TRUNCATE)');
      expect(fakeDb.close).toHaveBeenCalledTimes(1);
      expect(exit).toHaveBeenCalledWith(0);
    } finally {
      proc.parentPort = savedPort;
      g.db = savedDb;
    }
  });
});
