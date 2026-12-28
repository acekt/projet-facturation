/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : parcours d'interface ciblés (Clients, Services, Stock).
 * Prérequis : base préparée par tools/seed-app-db.seed.ts, application lancée par tools/launch-app.mjs sur CETTE base.
 * Variables : AUDIT08_DIR (preuves), AUDIT08_APP_DB (base de l'application, lue en lecture seule pour vérifier les effets).
 * Attendus : parité entre ce que l'interface propose et ce que le serveur autorise (ADR-0029 ; constats S-02, K-04).
 */
import { test, expect, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const auditDir = path.resolve(process.env.AUDIT08_DIR as string);
const appDb = path.resolve(process.env.AUDIT08_APP_DB as string);
const out = path.join(auditDir, 'playwright', 'lot-1a');
const PASSWORD = 'Audit08#Synthetique!';
// Nom unique par passage : un nom fixe ferait passer U-02 à tort au 2e passage (création refusée pour doublon, ancien client trouvé).
const U02_STAMP = Date.now();
const U02_NAME = `Client UI U02 ${U02_STAMP} (fictif)`;
const U02_EMAIL = `u02-${U02_STAMP}@audit08.test`;

function readDb<T>(sql: string, ...params: unknown[]): T {
  const db = new Database(appDb, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(sql).get(...params) as T;
  } finally {
    db.close();
  }
}

function watch(page: Page): { errors: string[]; external: string[] } {
  const seen = { errors: [] as string[], external: [] as string[] };
  page.on('console', (m) => {
    if (m.type() === 'error') seen.errors.push(m.text().slice(0, 300));
  });
  page.on('request', (r) => {
    if (!/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(r.url()) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) seen.external.push(r.url());
  });
  return seen;
}

async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120_000 });
  await page.waitForLoadState('networkidle');
}

/**
 * Ouvre un module du shell et attend qu'il soit RÉELLEMENT affiché : disparition de « Chargement du module… »
 * puis présence d'un texte témoin. Sans cela, un test d'absence (« aucun bouton ») passe à tort pendant le chargement
 * (faux succès constaté au premier passage du lot 1A, captures U-03 et U-04).
 */
async function openModule(page: Page, label: string, witness: string): Promise<void> {
  await page.getByRole('button', { name: label, exact: true }).first().click();
  await expect(page.getByText('Chargement du module...')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByText(witness).first()).toBeVisible({ timeout: 60_000 });
}

function save(name: string, data: unknown): void {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 2));
}

test.describe.configure({ mode: 'serial' });

test('U-01 connexion d’un admin : l’application s’ouvre sans erreur', async ({ page }) => {
  const seen = watch(page);
  await login(page, 'admin-a@audit08.test');
  await page.screenshot({ path: path.join(out, 'U-01-accueil-admin.png'), fullPage: true });
  save('U-01', { url: page.url(), ...seen });
  expect(new URL(page.url()).pathname).toBe('/');
  expect(seen.external).toEqual([]);
});

test('U-02 création d’un client par l’interface : visible dans la liste et écrite dans la bonne organisation', async ({ page }) => {
  const seen = watch(page);
  await login(page, 'admin-a@audit08.test');
  await openModule(page, 'Clients', 'Client A1 (fictif)');
  await page.getByRole('button', { name: /Nouveau client/ }).first().click();
  await page.getByPlaceholder('Saisir la raison sociale ou le nom...').fill(U02_NAME);
  await page.getByPlaceholder('Saisir le numéro de téléphone...').fill('+241 06 06 06 06');
  await page.getByPlaceholder("Saisir l'adresse e-mail...").fill(U02_EMAIL);
  await page.locator('[role="dialog"] button[type="submit"]').click();
  await expect(page.getByText(U02_NAME).first()).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: path.join(out, 'U-02-client-cree.png'), fullPage: true });
  const row = readDb<{ tenant_id: string; created_by: string; phone: string } | undefined>(
    `SELECT tenant_id, created_by, phone FROM clients WHERE name = ? AND deletedAt IS NULL`, U02_NAME);
  save('U-02', { row, ...seen });
  expect(row).toEqual({ tenant_id: 'tenant-audit08-a', created_by: 'audit08-admin-a', phone: '+241 06 06 06 06' });
});

test('U-03 parité des droits : un user ne se voit pas proposer la création d’un service', async ({ page }) => {
  await login(page, 'user-a@audit08.test');
  await openModule(page, 'Services', 'Prestation UI A1 (fictif)');
  const visible = await page.getByRole('button', { name: /Nouveau service/ }).count();
  await page.screenshot({ path: path.join(out, 'U-03-services-user.png'), fullPage: true });
  save('U-03', { boutonsNouveauService: visible });
  expect(visible).toBe(0);
});

test('U-04 parité des droits : un user ne se voit pas proposer d’entrée ni de sortie de stock manuelle', async ({ page }) => {
  const seen = watch(page);
  await login(page, 'user-a@audit08.test');
  await openModule(page, 'Gestion de stock', 'Article UI A1 (fictif)');
  const sortie = page.getByRole('button', { name: /Sortie/ });
  const visibles = await sortie.count();
  const stockAvant = readDb<{ stockQuantity: number }>(`SELECT stockQuantity FROM services WHERE name = 'Article UI A1 (fictif)'`).stockQuantity;
  let messages: string[] = [];
  if (visibles > 0) {
    await sortie.first().click();
    await page.locator('#quantity').fill('1');
    await page.locator('[role="dialog"] button[type="submit"]').click();
    await page.waitForTimeout(3_000);
    messages = await page.locator('[data-sonner-toast]').allInnerTexts();
  }
  await page.screenshot({ path: path.join(out, 'U-04-stock-user.png'), fullPage: true });
  const stockApres = readDb<{ stockQuantity: number }>(`SELECT stockQuantity FROM services WHERE name = 'Article UI A1 (fictif)'`).stockQuantity;
  save('U-04', { boutonsSortieVisibles: visibles, messages, stockAvant, stockApres, ...seen });
  expect(stockApres).toBe(stockAvant);
  expect(visibles).toBe(0);
});
