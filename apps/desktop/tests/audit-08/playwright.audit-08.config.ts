/**
 * OUTIL D'AUDIT — Mission 08. Ne fait pas partie de l'application.
 *
 * Configuration Playwright dédiée à l'audit. À la différence de `playwright.config.ts` :
 *  - elle ne démarre AUCUN serveur : l'application est lancée à part (`next dev`) sur une base
 *    temporaire (TEST_DB_PATH) avec un environnement neutralisé (cloud injoignable, IA et SMTP vides) ;
 *  - elle n'écrit RIEN dans le dépôt : rapports, traces, captures et états de session vont dans AUDIT08_DIR ;
 *  - elle ne réutilise pas les états `tests/e2e/.auth/*.json` suivis par Git.
 *
 * Variables : AUDIT08_DIR (obligatoire), AUDIT08_BASE_URL (défaut http://localhost:3108).
 */
import { defineConfig, devices } from '@playwright/test';
import path from 'path';

const auditDir = process.env.AUDIT08_DIR;
if (!auditDir) throw new Error('[audit-08] AUDIT08_DIR est obligatoire (dossier des preuves, hors du dépôt).');
const out = path.join(path.resolve(auditDir), 'playwright');

export default defineConfig({
  testDir: path.join(__dirname),
  testMatch: /.*\.audit\.spec\.ts$/,
  outputDir: path.join(out, 'results'),
  timeout: 120_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: path.join(out, 'report.json') }]],
  use: {
    ...devices['Desktop Chrome'],
    baseURL: process.env.AUDIT08_BASE_URL || 'http://localhost:3108',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1280, height: 800 },
    actionTimeout: 20_000,
    navigationTimeout: 90_000,
  },
});
