/**
 * M08-020 : le serveur Next embarqué dans l'installeur ne contenait pas le paquet `next`
 * (« Cannot find module 'next' »). Cause : `outputFileTracingExcludes` contenait le motif nu
 * 'dist/**', que Next applique « n'importe où dans le chemin » (picomatch, option contains) :
 * il retirait node_modules/next/dist et tout dossier dist/ de dépendance du serveur autonome.
 *
 * Ce test rejoue la règle exacte de Next 16 (build/collect-build-traces.js, makeIgnoreFn) :
 * motifs des clés qui correspondent à 'next-server', chemins relatifs à la racine du monorepo.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'module';
import path from 'path';

const require = createRequire(import.meta.url);
const picomatch = require('next/dist/compiled/picomatch') as (
  glob: string | string[],
  options?: Record<string, unknown>
) => (input: string) => boolean;

async function loadExcludes(): Promise<Record<string, string[]>> {
  const mod = await import(path.resolve(__dirname, '../../next.config.mjs'));
  return (mod.default?.outputFileTracingExcludes ?? {}) as Record<string, string[]>;
}

async function nextServerIgnore() {
  const excludes = await loadExcludes();
  const patterns = Object.keys(excludes)
    .filter((key) => picomatch(key)('next-server'))
    .flatMap((key) => excludes[key]);
  const isMatch = picomatch(patterns, { contains: true, dot: true });
  return (rel: string) => patterns.length > 0 && isMatch(rel);
}

describe('M08-020 — exclusions du serveur autonome Next', () => {
  it('ne retirent ni le paquet next ni les dossiers dist/ des dépendances', async () => {
    const ignored = await nextServerIgnore();
    const indispensables = [
      'node_modules/next/package.json',
      'node_modules/next/dist/server/next.js',
      'node_modules/next/dist/server/lib/start-server.js',
      'node_modules/next/dist/compiled/next-server/app-page.runtime.prod.js',
      'node_modules/styled-jsx/dist/index/index.js',
    ];
    expect(indispensables.filter(ignored)).toEqual([]);
  });

  it('retirent toujours les sorties electron-builder et les icônes de l\'application', async () => {
    const ignored = await nextServerIgnore();
    expect(ignored('apps/desktop/dist/win-unpacked/Facturier.exe')).toBe(true);
    expect(ignored('apps/desktop/dist/Facturier-Setup-1.0.0.exe')).toBe(true);
    expect(ignored('apps/desktop/build/icon.ico')).toBe(true);
  });
});
