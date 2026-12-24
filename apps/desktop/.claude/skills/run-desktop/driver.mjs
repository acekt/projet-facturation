#!/usr/bin/env node
/**
 * Driver for the Facturier desktop app (Next.js renderer), for agents.
 *
 * Opens a running `next dev` server in headless Chromium (Playwright), gets into the app
 * (setup wizard on a fresh database, otherwise the login form), then clicks sidebar sections
 * and takes one screenshot of each. The app is a single-page shell: the URL stays on `/`, and
 * sections are opened through sidebar BUTTONS, not links.
 *
 * Usage (from apps/desktop):
 *   node .claude/skills/run-desktop/driver.mjs --base http://localhost:3108 --out <dir> \
 *        [--nav "Clients,Factures"] [--email x] [--password y] [--timeout 240] [--headed]
 *
 * Writes <out>/NN-<name>.png, <out>/report.json (final URL, console errors, steps).
 * Exit code 0 = every step passed; 1 = a step failed (<out>/FAILED.png shows where).
 */
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};
const base = arg('base', 'http://localhost:3108').replace(/\/$/, '');
const out = path.resolve(arg('out', 'run-desktop-shots'));
const nav = arg('nav', 'Clients').split(',').map((s) => s.trim()).filter(Boolean);
const email = arg('email', 'admin.demo@example.invalid');
const password = arg('password', 'DemoRun2026x');
const headed = process.argv.includes('--headed');
const timeoutMs = Number(arg('timeout', '240')) * 1000; // first compile of a route on this machine: up to minutes

fs.mkdirSync(out, { recursive: true });
const report = { base, steps: [], consoleErrors: [], finalUrl: null, ok: false };
let n = 0;
const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9]+/g, '-').toLowerCase();

const browser = await chromium.launch({ headless: !headed });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
page.on('console', (m) => m.type() === 'error' && report.consoleErrors.push(m.text()));
page.on('pageerror', (e) => report.consoleErrors.push(`pageerror: ${e.message}`));

async function shot(name) {
  const file = path.join(out, `${String(++n).padStart(2, '0')}-${slug(name)}.png`);
  // caret:'initial' — Playwright's default caret hiding injects `caret-color: transparent` into
  // inputs; on a page not yet hydrated (login/setup) React then logs a fake hydration mismatch.
  await page.screenshot({ path: file, caret: 'initial' });
  report.steps.push({ step: name, screenshot: file });
  console.log(`[driver] ${name} -> ${file}`);
}

// The dashboard's sidebar is the proof that the authenticated shell has rendered.
const shellReady = () =>
  page.getByRole('button', { name: 'Tableau de bord', exact: true }).waitFor({ timeout: timeoutMs });

try {
  // First request after `next dev` starts compiles the route: allow minutes, not seconds.
  await page.goto(`${base}/`, { timeout: timeoutMs, waitUntil: 'domcontentloaded' });
  await page.waitForURL(/\/(setup|login)?(\?.*)?$/, { timeout: timeoutMs });
  const where = new URL(page.url()).pathname;
  console.log(`[driver] landed on ${where}`);

  if (where === '/setup') {
    await shot('setup-step1');
    await page.getByRole('textbox', { name: /Nom commercial/ }).fill('Entreprise Démo Run');
    await page.getByRole('button', { name: /Continuer vers l'accès/ }).click();
    await page.getByRole('textbox', { name: 'Nom et prénom complet *' }).fill('Admin Démo');
    await page.getByRole('textbox', { name: 'Adresse email de connexion *' }).fill(email);
    await page.getByRole('textbox', { name: 'Mot de passe maître *' }).fill(password);
    await shot('setup-step2');
    await page.getByRole('button', { name: 'Lancer Facturier' }).click();
  } else if (where === '/login') {
    await shot('login');
    await page.locator('#username').fill(email);
    await page.locator('#password').fill(password);
    await page.getByRole('button', { name: 'Se connecter' }).click();
  }

  await shellReady();
  await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {});
  await shot('tableau-de-bord');

  for (const section of nav) {
    // With data, sidebar buttons carry a counter badge: the accessible name becomes
    // "Factures 12" / "Gestion de stock 2", so match the label plus an optional number.
    const esc = section.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    await page.getByRole('button', { name: new RegExp(`^${esc}(\\s*\\d+)?$`) }).first().click();
    // Each section compiles on first open in dev mode; wait for the page heading to change.
    await page.getByRole('heading', { level: 1, name: new RegExp(section, 'i') }).first()
      .waitFor({ timeout: 180_000 }).catch(() => {});
    await page.waitForLoadState('networkidle', { timeout: 60_000 }).catch(() => {});
    // Sections fade in (framer-motion) and the clicked button keeps a hover style: park the
    // mouse and let the animation finish, or the screenshot shows a half-transparent page.
    await page.mouse.move(1270, 790);
    await page.waitForTimeout(1200);
    await shot(section);
  }
  report.ok = true;
} catch (err) {
  report.error = String(err?.message || err);
  console.error(`[driver] FAILED: ${report.error}`);
  await page.screenshot({ path: path.join(out, 'FAILED.png') }).catch(() => {});
} finally {
  report.finalUrl = page.url();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(`[driver] ok=${report.ok} consoleErrors=${report.consoleErrors.length} report=${path.join(out, 'report.json')}`);
  await browser.close();
  process.exit(report.ok ? 0 : 1);
}
