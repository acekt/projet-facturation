/// <reference types="vitest" />
/**
 * OUTIL D'AUDIT — Mission 05. Réexécute, sans les modifier, des tests de performance et de
 * synchronisation DÉJÀ présents dans le dépôt mais jamais lancés par `npm test`
 * (hors du motif `tests/unit/**`). Même environnement que la configuration principale.
 */
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import path from 'path';

const root = path.resolve(__dirname, '../../..');

export default defineConfig({
  root,
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: true,
    fileParallelism: false,
    maxWorkers: 1,
    pool: 'forks',
    setupFiles: [path.join(root, 'tests/setup.ts')],
    include: [
      'tests/integration/sync-two-devices.test.ts',
      'tests/integration/batch-inserts.test.ts',
      'tests/performance/computeTotals.bench.test.ts',
    ],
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
