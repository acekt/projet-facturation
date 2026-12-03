/**
 * Processus principal Electron (2026-11-23) :
 *  - instance unique : le 23/11, deux instances ont tourné en même temps sur la même base (ports 3000 et 3001) ;
 *  - splash en production : il n'était ouvert qu'en développement, si bien que rien ne s'affichait pendant
 *    le démarrage du serveur embarqué (une dizaine de secondes) et l'utilisateur relançait l'application.
 * Vérification statique de l'ordre des opérations dans main.js (Electron n'est pas lancé en test unitaire).
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const windowJs = fs.readFileSync(path.join(root, 'main', 'window.js'), 'utf8');
const at = (needle: string) => {
  const i = main.indexOf(needle);
  expect(i, needle).toBeGreaterThan(-1);
  return i;
};

describe('Instance unique', () => {
  it('le verrou est demandé avant toute initialisation (journal, IPC, base, serveur)', () => {
    const lock = at('app.requestSingleInstanceLock()');
    expect(lock).toBeGreaterThan(at("app.setName('Facturier')")); // userData dépend du nom
    expect(lock).toBeLessThan(at('initLogger(USER_DATA_PATH)'));
    expect(lock).toBeLessThan(at('registerAllIpcHandlers({'));
    expect(lock).toBeLessThan(at('app.whenReady()'));
  });

  it('un second lancement quitte et remet la fenêtre existante au premier plan', () => {
    expect(main).toMatch(/if \(!app\.requestSingleInstanceLock\(\)\) \{\s*app\.quit\(\);\s*return;/);
    expect(main).toMatch(/app\.on\('second-instance',[\s\S]*?focusExistingWindow\(\)/);
    expect(windowJs).toMatch(/function focusExistingWindow\(\)/);
    expect(windowJs).toMatch(/module\.exports = \{[\s\S]*focusExistingWindow/);
  });
});

describe('Splash en production', () => {
  it('ouvert avant le démarrage du serveur embarqué, fermé avant un message d\'erreur', () => {
    const prodBranch = main.slice(at('const appSecrets = loadOrGenerateSecrets'));
    const splash = prodBranch.indexOf('createSplashWindow(');
    const server = prodBranch.indexOf('await startNextServer(');
    const closeBeforeDialog = prodBranch.indexOf('closeSplashWindow()');
    const dialogBox = prodBranch.indexOf('dialog.showErrorBox(');
    expect(splash).toBeGreaterThan(-1);
    expect(splash).toBeLessThan(server);
    expect(closeBeforeDialog).toBeGreaterThan(-1);
    expect(closeBeforeDialog).toBeLessThan(dialogBox);
  });

  it('ne peut pas rester affiché indéfiniment quand le serveur est prêt', () => {
    expect(windowJs).toContain('SPLASH_MAX_MS_READY_SERVER');
    expect(windowJs).toMatch(/if \(splashTimeout\) clearTimeout\(splashTimeout\)/);
  });
});
