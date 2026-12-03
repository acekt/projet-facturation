/**
 * OUTIL D'AUDIT — Mission 08, lot 0. Contrôle du lancement réel de l'application sur une base temporaire.
 *
 * Prérequis : `next dev` lancé à part avec TEST_DB_PATH pointant vers une base NEUVE dans AUDIT08_DIR
 * et un environnement neutralisé. Sur une base neuve, l'application doit proposer l'installation.
 *
 * Ce fichier ne fait que constater : il n'installe rien et ne soumet aucun formulaire.
 */
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const auditDir = path.resolve(process.env.AUDIT08_DIR as string);
const shots = path.join(auditDir, 'playwright', 'screenshots');

test.beforeAll(() => {
  fs.mkdirSync(shots, { recursive: true });
});

test('A0.1 la sonde de santé répond', async ({ request }) => {
  const res = await request.get('/api/health');
  const body = await res.text();
  fs.writeFileSync(path.join(auditDir, 'playwright', 'A0.1-health.txt'), `${res.status()}\n${body}\n`);
  expect(res.status()).toBe(200);
});

test('A0.2 sur base neuve, la racine mène à l’assistant d’installation', async ({ page }) => {
  const consoleErrors: string[] = [];
  const requests: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('request', (r) => requests.push(r.url()));

  await page.goto('/');
  await page.waitForLoadState('networkidle');
  await page.screenshot({ path: path.join(shots, 'A0.2-racine.png'), fullPage: true });

  const external = requests.filter((u) => !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(u) && !u.startsWith('data:'));
  fs.writeFileSync(
    path.join(auditDir, 'playwright', 'A0.2-observations.json'),
    JSON.stringify({ finalUrl: page.url(), consoleErrors, requestCount: requests.length, external }, null, 2),
  );

  expect(new URL(page.url()).pathname).toBe('/setup');
});
