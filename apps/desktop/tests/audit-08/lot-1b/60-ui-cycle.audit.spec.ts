/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : parcours d'interface ciblés (annulation, règlement partiel).
 * Prérequis : base préparée par tools/seed-app-db-1b.seed.ts ; application lancée par tools/launch-app.mjs sur CETTE base.
 * Variables : AUDIT08_DIR, AUDIT08_APP_DB (lecture seule), AUDIT08_SEED (fichier JSON de la préparation : numéros des factures).
 * Leçons du lot 1A appliquées : attente du chargement effectif du module et d'un texte témoin avant tout constat.
 */
import { test, expect, type Page } from '@playwright/test';
import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const auditDir = path.resolve(process.env.AUDIT08_DIR as string);
const appDb = path.resolve(process.env.AUDIT08_APP_DB as string);
const seed = JSON.parse(fs.readFileSync(process.env.AUDIT08_SEED as string, 'utf8')) as {
  article: string;
  aAnnuler: { id: string; number: string };
  aEncaisser: { id: string; number: string; total: number };
};
const out = path.join(auditDir, 'playwright', 'lot-1b');
const PASSWORD = 'Audit08#Synthetique!';

function readDb<T>(sql: string, ...params: unknown[]): T {
  const db = new Database(appDb, { readonly: true, fileMustExist: true });
  try {
    return db.prepare(sql).get(...params) as T;
  } finally {
    db.close();
  }
}
function save(name: string, data: unknown): void {
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 2));
}
async function login(page: Page, email: string): Promise<void> {
  await page.goto('/login');
  await page.locator('#username').fill(email);
  await page.locator('#password').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 120_000 });
}
async function openInvoices(page: Page, witness: string): Promise<void> {
  // Le lien porte un badge (« Factures 2 ») : nom accessible commençant par « Factures ».
  await page.getByRole('button', { name: /^Factures(\s|$)/ }).first().click();
  await expect(page.getByText('Chargement du module...')).toHaveCount(0, { timeout: 120_000 });
  await expect(page.getByText(witness).first()).toBeVisible({ timeout: 60_000 });
}
async function openRowMenu(page: Page, number: string): Promise<void> {
  const row = page.locator('tr, [data-slot="card"], div').filter({ hasText: number }).filter({ has: page.getByRole('button', { name: 'Actions de la facture' }) }).last();
  await row.getByRole('button', { name: 'Actions de la facture' }).click();
}

test.describe.configure({ mode: 'serial' });

test('U-05 annulation d’une facture par un admin : effets à l’écran et en base', async ({ page }) => {
  const n = seed.aAnnuler.number;
  await login(page, 'admin-a@audit08.test');
  await openInvoices(page, n);
  await openRowMenu(page, n);
  await page.getByRole('menuitem', { name: /Annuler la facture/ }).click();
  await page.getByRole('button', { name: /Confirmer l'annulation/ }).click();
  await expect(page.getByText('Facture annulée avec succès').first()).toBeVisible({ timeout: 30_000 });
  await page.waitForTimeout(1_500);
  const encoreVisible = await page.getByText(n, { exact: true }).count();
  await page.screenshot({ path: path.join(out, 'U-05-apres-annulation.png'), fullPage: true });
  const row = readDb<{ status: string; deletedAt: string | null; number: string }>('SELECT status, deletedAt, number FROM invoices WHERE id = ?', seed.aAnnuler.id);
  const avoir = readDb<{ n: number; total: number }>('SELECT COUNT(*) AS n, COALESCE(SUM(total),0) AS total FROM credit_notes WHERE invoiceId = ? AND deletedAt IS NULL', seed.aAnnuler.id);
  const stock = readDb<{ stockQuantity: number }>('SELECT stockQuantity FROM services WHERE id = ?', seed.article).stockQuantity;
  save('U-05', { numero: n, encoreVisibleDansLaListe: encoreVisible, row, avoir, stockApresAnnulation: stock, stockAvantFacture: 10 });
  expect(row.status).toBe('cancelled');
  expect(row.number).toBe(n);
  expect(avoir.n).toBe(1);
  expect(stock).toBe(10);
});

test('U-06 règlement partiel par un user sur sa facture : statut et écriture au livre', async ({ page }) => {
  const n = seed.aEncaisser.number;
  await login(page, 'user-a@audit08.test');
  await openInvoices(page, n);
  await openRowMenu(page, n);
  await page.getByRole('menuitem', { name: /Enregistrer un règlement/ }).click();
  // Le formulaire propose un « type de règlement » (« Solde complet (100%) » verrouille le montant) : choisir l'autre type.
  await page.getByRole('combobox').filter({ hasText: /Solde complet/ }).first().click();
  const options = await page.getByRole('option').allInnerTexts();
  await page.getByRole('option').filter({ hasNotText: /Solde complet/ }).first().click();
  await page.locator('#payment-amount').fill('30000');
  await page.getByRole('button', { name: /Enregistrer le règlement/ }).click();
  save('U-06-options-type-reglement', options);
  await page.waitForTimeout(3_000);
  const messages = await page.locator('[data-sonner-toast]').allInnerTexts();
  await page.screenshot({ path: path.join(out, 'U-06-apres-reglement.png'), fullPage: true });
  const paye = readDb<{ t: number }>('SELECT COALESCE(SUM(amount),0) AS t FROM payments WHERE invoiceId = ? AND deletedAt IS NULL', seed.aEncaisser.id).t;
  const statut = readDb<{ status: string }>('SELECT status FROM invoices WHERE id = ?', seed.aEncaisser.id).status;
  const livre = readDb<{ c: number }>(`SELECT COUNT(*) AS c FROM ledger_entries WHERE linkedInvoiceId = ? AND type = 'IN' AND deletedAt IS NULL`, seed.aEncaisser.id).c;
  save('U-06', { numero: n, messages, paye, statut, livre });
  expect(paye).toBe(30_000);
  expect(statut).toBe('PARTIALLY_PAID');
  expect(livre).toBe(1);
});
