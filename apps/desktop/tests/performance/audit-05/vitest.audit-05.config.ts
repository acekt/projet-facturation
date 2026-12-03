/// <reference types="vitest" />
/**
 * OUTIL D'AUDIT — Mission 05 (performance). Ne fait pas partie de l'application.
 *
 * Configuration Vitest dédiée aux mesures. Elle n'est jamais chargée par `npm test`
 * (qui utilise `vitest.config.ts`, limité à `tests/unit/**`), et `tests/performance`
 * est exclu du `tsconfig.json` (aucun effet sur `npm run typecheck`).
 *
 * Variables :
 *  - PERF_TIER        : S | M | L (volume synthétique, défaut S)
 *  - PERF_DB_DIR      : dossier des bases temporaires et des résultats (défaut : dossier temporaire)
 *  - PERF_AUDIT_INCLUDE : motif de fichiers à exécuter (défaut : tests/performance/audit-05/**\/*.audit.perf.ts)
 *
 * Aucune variable de l'utilisateur n'est lue : secrets de session et clé IA sont des
 * valeurs factices propres au banc, et `fetch` est intercepté (aucun appel réseau).
 */
import { defineConfig } from 'vitest/config';
import path from 'path';
import os from 'os';

const root = path.resolve(__dirname, '../../..');
const tier = (process.env.PERF_TIER || 'S').toUpperCase();
const dbDir = process.env.PERF_DB_DIR || os.tmpdir();

export default defineConfig({
  root,
  test: {
    environment: 'node',
    globals: true,
    pool: 'forks',
    fileParallelism: false,
    maxWorkers: 1,
    include: [process.env.PERF_AUDIT_INCLUDE || 'tests/performance/audit-05/**/*.audit.perf.ts'],
    testTimeout: 3_600_000,
    hookTimeout: 3_600_000,
    env: {
      PERF_TIER: tier,
      TEST_DB_PATH: path.join(dbDir, `facturier-perf-audit-${tier}.sqlite`),
      // Valeurs factices propres au banc (jamais celles de l'utilisateur)
      SESSION_SECRET: 'perf-audit-session-secret-0123456789abcdef0123456789',
      PASSWORD_SALT: 'perf-audit-password-salt-0123456789',
      GEMINI_API_KEY: 'perf-audit-dummy-key',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'perf-audit-anon',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
  resolve: {
    alias: {
      '@': root,
      '@/lib': path.join(root, 'lib'),
      '@/app': path.join(root, 'app'),
      '@/components': path.join(root, 'components'),
      '@/hooks': path.join(root, 'hooks'),
      '@workspace/ui': path.resolve(root, '../../packages/ui/src'),
      '@workspace/database': path.resolve(root, '../../packages/database/src'),
    },
  },
});
