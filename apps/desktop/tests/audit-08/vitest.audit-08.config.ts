/// <reference types="vitest" />
/**
 * OUTIL D'AUDIT — Mission 08 (audit fonctionnel, workflows, robustesse). Ne fait pas partie de l'application.
 *
 * Configuration Vitest dédiée au harnais d'audit. Elle n'est jamais chargée par `npm test`
 * (`vitest.config.ts` se limite à `tests/unit/**`).
 *
 * Garanties :
 *  - le VRAI module `@/lib/db` est utilisé (migrations réelles, WAL), sur une base temporaire
 *    distincte pour chaque fichier de test, créée dans AUDIT08_DIR (voir harness/setup.ts) ;
 *  - aucune variable de l'utilisateur n'est lue : secrets factices propres au harnais,
 *    Supabase pointé vers une adresse locale injoignable, clés IA et SMTP vides ;
 *  - `fetch` est intercepté : toute requête réseau échoue comme hors connexion et est consignée.
 *
 * Variables :
 *  - AUDIT08_DIR     : dossier des bases temporaires et des preuves (défaut : <tmp>/facturier-audit-08)
 *  - AUDIT08_INCLUDE : motif des fichiers à exécuter (défaut : tests/audit-08/**\/*.audit.test.ts)
 */
import { defineConfig } from 'vitest/config';
import path from 'path';

const root = path.resolve(__dirname, '../..');

export default defineConfig({
  root,
  test: {
    environment: 'node',
    globals: true,
    pool: 'forks',
    isolate: true,
    fileParallelism: false,
    maxWorkers: 1,
    include: [process.env.AUDIT08_INCLUDE || 'tests/audit-08/**/*.audit.test.ts'],
    setupFiles: [path.join(root, 'tests/audit-08/harness/setup.ts')],
    testTimeout: 120_000,
    hookTimeout: 120_000,
    env: {
      SESSION_SECRET: 'audit08-session-secret-0123456789abcdef0123456789',
      PASSWORD_SALT: 'audit08-password-salt-0123456789',
      NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
      NEXT_PUBLIC_SUPABASE_ANON_KEY: 'audit08-anon-key-factice',
      NEXT_PUBLIC_POWERSYNC_URL: '',
      GEMINI_API_KEY: '',
      NEXT_PUBLIC_GEMINI_API_KEY: '',
      OPENAI_API_KEY: '',
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASS: '',
      SMTP_PASSWORD: '',
      MAIL_HOST: '',
      FACTURIER_DEVICE_PREFIX: '',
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
