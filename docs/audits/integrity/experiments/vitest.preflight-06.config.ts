/// <reference types="vitest" />
/**
 * EXPÉRIENCES DE PREFLIGHT — Mission 06 (étape A, lecture seule sur le projet).
 * Ne fait pas partie de l'application. Exécute le VRAI code (CloudSyncService, InvoiceRepository)
 * contre des bases SQLite TEMPORAIRES et un cloud Supabase SIMULÉ en mémoire.
 *
 * Sécurité :
 *  - `@/lib/db` est TOUJOURS simulé par les expériences (aucune ouverture de la base réelle) ;
 *  - TEST_DB_PATH pointe malgré tout vers un fichier temporaire (filet de sécurité) ;
 *  - aucune URL ni clé réelle : `fetch` est intercepté, Supabase est un faux en mémoire.
 *
 * Lancement (PowerShell, depuis la racine du dépôt) :
 *   $env:PREFLIGHT_DIR='<dossier temporaire>'
 *   npx --no-install vitest run --config docs/audits/integrity/experiments/vitest.preflight-06.config.ts
 */
import { defineConfig } from 'vitest/config';
import path from 'path';
import os from 'os';

const repo = path.resolve(__dirname, '../../../..');
const desktop = path.join(repo, 'apps/desktop');
const work = process.env.PREFLIGHT_DIR || path.join(os.tmpdir(), 'facturier-preflight-06');

export default defineConfig({
  root: repo,
  test: {
    environment: 'node',
    globals: true,
    pool: 'forks',
    fileParallelism: false,
    maxWorkers: 1,
    include: ['docs/audits/integrity/experiments/**/*.exp.ts'],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    env: {
      PREFLIGHT_DIR: work,
      TEST_DB_PATH: path.join(work, 'filet-de-securite-jamais-utilise.sqlite'),
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'preflight-06-anon',
      SESSION_SECRET: 'preflight-06-session-secret-0123456789abcdef0123',
      PASSWORD_SALT: 'preflight-06-salt-0123456789',
      NEXT_TELEMETRY_DISABLED: '1',
    },
  },
  resolve: {
    alias: {
      '@': desktop,
      '@/lib': path.join(desktop, 'lib'),
      '@/app': path.join(desktop, 'app'),
      '@/components': path.join(desktop, 'components'),
      '@workspace/database': path.join(repo, 'packages/database/src'),
      '@workspace/ui': path.join(repo, 'packages/ui/src'),
    },
  },
});
