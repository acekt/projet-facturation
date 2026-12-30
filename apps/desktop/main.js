/**
 * main.js — Processus Principal Electron "Facturier" (Modularisé Lot J / P5)
 * =========================================================================
 * Découpé en modules spécialisés sous main/ :
 *  - main/logging.js : Journal persistant userData/main.log et console
 *  - main/secrets.js : Gestion robuste des secrets cryptographiques
 *  - main/backup.js  : Sauvegarde journalière vérifiée de la base SQLite
 *  - main/server.js  : Cycle de vie du serveur Next.js standalone (anti-zombie)
 *  - main/window.js  : Splash screen, BrowserWindow et confinement strict
 *  - main/ipc.js     : Handlers IPC avec validation d'expéditeur (validateSender)
 *  - main/updater.js : Mises à jour automatiques via electron-updater
 */

'use strict';

const { app, Menu, BrowserWindow, dialog } = require('electron');
const path = require('path');
Menu.setApplicationMenu(null);

app.setName('Facturier');
process.setMaxListeners(20);

// ── Instance unique (2026-11-23) : un second lancement ne démarre ni un second serveur ni une seconde
// fenêtre sur la même base ; il remet au premier plan l'instance déjà ouverte (événement 'second-instance').
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return; // retour de module CommonJS : rien d'autre n'est initialisé dans ce processus
}

const USER_DATA_PATH = app.getPath('userData');
const isDev = !app.isPackaged;

if (isDev) {
  // Neutralise le bruit Crashpad 0x2 sous Windows lorsqu'aucun pipe de télémétrie n'est configuré
  app.commandLine.appendSwitch('disable-crash-reporter');
}
// Prévient les plantages OOM (Out of Memory) du processus renderer Chromium
app.commandLine.appendSwitch('js-flags', '--max-old-space-size=4096');

const { initLogger, logToFile } = require('./main/logging');
const { loadOrGenerateSecrets } = require('./main/secrets');
const { performDailyBackup } = require('./main/backup');
const {
  findAvailablePort,
  scanForDevServer,
  resolveStandaloneServer,
  waitForServer,
  killNextProcess,
  shutdownNextServer,
  startNextServer,
} = require('./main/server');
const {
  createSplashWindow,
  closeSplashWindow,
  focusExistingWindow,
  createMainWindow,
  getMainWindow,
  notifyAppReady,
  setWindowControls,
} = require('./main/window');
const { validateSender, registerAllIpcHandlers, cleanupTempFiles } = require('./main/ipc');
const { setupAutoUpdater, registerUpdaterIpc } = require('./main/updater');

initLogger(USER_DATA_PATH);

const STANDALONE_SERVER = resolveStandaloneServer(process.resourcesPath, __dirname);

logToFile(
  'INFO',
  `Démarrage — mode: ${isDev ? 'DÉVELOPPEMENT' : 'PRODUCTION'} | server: ${STANDALONE_SERVER} | userData: ${USER_DATA_PATH}`
);

let isServerReady = false;

// ── Enregistrement des IPC Handlers
registerAllIpcHandlers({
  userDataPath: USER_DATA_PATH,
  getMainWindow,
  setWindowControls,
  logToFile,
  onAppReady: notifyAppReady,
});

registerUpdaterIpc({
  validateSender,
  isDev,
  logToFile,
});

// ── Second lancement : remettre l'instance existante au premier plan (fenêtre principale ou splash).
app.on('second-instance', () => {
  logToFile('INFO', '[Instance] Second lancement détecté — mise au premier plan de la fenêtre existante.');
  focusExistingWindow();
});

// ── Cycle de vie de l'application
app.whenReady().then(async () => {
  cleanupTempFiles(USER_DATA_PATH, logToFile);
  performDailyBackup(USER_DATA_PATH, logToFile, isDev);
  let port;

  if (isDev) {
    createSplashWindow({
      resourcesPath: process.resourcesPath,
      baseDir: __dirname,
      logToFile,
    });

    let foundPort = null;
    while (!foundPort) {
      logToFile('INFO', '[Dev] Recherche du serveur Next.js en cours (timeout 120s)...');
      let attempts = 0;
      let startTime = Date.now();

      while (!foundPort && (Date.now() - startTime) < 120000) {
        foundPort = await scanForDevServer();
        if (!foundPort) {
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      }

      if (foundPort) {
        port = foundPort;
        logToFile('INFO', `[Dev] Serveur Next.js détecté avec succès sur le port ${port} !`);
        try {
          await waitForServer(`http://127.0.0.1:${port}`, 60000, logToFile);
          isServerReady = true;
        } catch (e) {
          logToFile('WARN', `[Dev] Health check timeout: ${e.message} — tentative de chargement quand même.`);
        }
      } else {
        logToFile('ERROR', '[Dev] Impossible de trouver Next.js après 120 secondes. Avez-vous lancé npm run dev ?');
        const retry = dialog.showMessageBoxSync({
          type: 'error',
          title: 'Serveur Introuvable',
          message: "Aucun serveur Next.js n'a été détecté après 120 secondes.\nVeuillez vérifier que 'npm run dev' est bien lancé dans un terminal.",
          buttons: ['Réessayer', 'Quitter'],
          defaultId: 0,
          cancelId: 1
        });

        if (retry === 1) {
          app.quit();
          return;
        }
      }
    }
  } else {
    const appSecrets = loadOrGenerateSecrets(USER_DATA_PATH, logToFile);
    // Splash dès le lancement (2026-11-23) : le serveur embarqué met plusieurs secondes à démarrer ;
    // sans retour visuel, l'utilisateur relançait l'application. Fermé à l'affichage de la fenêtre principale.
    createSplashWindow({
      resourcesPath: process.resourcesPath,
      baseDir: __dirname,
      logToFile,
    });
    try {
      port = await findAvailablePort(3000);
      await startNextServer({
        port,
        userDataPath: USER_DATA_PATH,
        standaloneServer: STANDALONE_SERVER,
        appSecrets,
        logToFile,
      });
    } catch (e) {
      // M08-021 : ne jamais ouvrir la fenêtre sur un serveur qui n'est pas celui de l'application.
      logToFile('ERROR', `[Server] Démarrage impossible : ${e.message}`);
      closeSplashWindow(); // le splash (toujours au premier plan) masquerait le message
      dialog.showErrorBox(
        'Facturier ne peut pas démarrer',
        "Le serveur interne de l'application n'a pas pu démarrer. Aucune donnée n'a été ouverte.\n\n" +
        `Détail : ${e.message}\n\nJournal : ${path.join(USER_DATA_PATH, 'main.log')}`
      );
      app.quit();
      return;
    }
    isServerReady = true;
  }

  createMainWindow({
    port,
    isDev,
    isServerReady,
    resourcesPath: process.resourcesPath,
    baseDir: __dirname,
    userDataPath: USER_DATA_PATH,
    logToFile,
    waitForServerFn: (url, timeout, logger) => waitForServer(url, timeout, logger),
    scanForDevServerFn: () => scanForDevServer(),
  });

  setupAutoUpdater({
    getMainWindow,
    isDev,
    logToFile,
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createMainWindow({
        port,
        isDev,
        isServerReady,
        resourcesPath: process.resourcesPath,
        baseDir: __dirname,
        userDataPath: USER_DATA_PATH,
        logToFile,
        waitForServerFn: (url, timeout, logger) => waitForServer(url, timeout, logger),
        scanForDevServerFn: () => scanForDevServer(),
      });
    }
  });
});

// ── Gestion de l'extinction et nettoyage anti-zombie Windows
// Mission 06 (ADR-0089) : arrêt propre du serveur (point de contrôle WAL, fermeture SQLite) avant de
// quitter ; arrêt forcé uniquement après 5 s, en dernier recours.
let shutdownStarted = false;
app.on('before-quit', (event) => {
  if (shutdownStarted) return;
  shutdownStarted = true;
  event.preventDefault();
  shutdownNextServer(logToFile, { timeoutMs: 5000 })
    .catch((e) => logToFile('WARN', `[Shutdown] Arrêt propre impossible : ${e.message}`))
    .finally(() => app.quit());
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

process.on('exit', () => {
  killNextProcess(logToFile);
});

process.on('SIGINT', () => {
  killNextProcess(logToFile);
  process.exit(0);
});

process.on('SIGTERM', () => {
  killNextProcess(logToFile);
  process.exit(0);
});
