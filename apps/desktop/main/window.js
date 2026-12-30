'use strict';

const path = require('path');
const fs = require('fs');
const { BrowserWindow, dialog, nativeImage, app, nativeTheme, screen } = require('electron');
const { openingSize } = require('./window-size');

/** Fond de fenêtre avant le premier rendu : celui des pages, pour éviter un éclair d'une autre couleur (ADR-0109). */
const WINDOW_BACKGROUND = { light: '#f3f6fc', dark: '#0a1228' };
/** Boutons réduire, agrandir et fermer, dessinés par Windows par-dessus la page : `light` sur la photo et le thème sombre. */
const CONTROL_COLORS = { light: '#ffffff', dark: '#0b1533' };
const CONTROLS_HEIGHT = 40;

function controlsOverlay(tone) {
  return { color: '#00000000', symbolColor: CONTROL_COLORS[tone], height: CONTROLS_HEIGHT };
}

/**
 * Accorde les boutons de la fenêtre à la page affichée derrière eux.
 * @param {unknown} tone 'light' ou 'dark' ; toute autre valeur est ignorée.
 * @returns {boolean} vrai si la couleur a été appliquée
 */
function setWindowControls(tone) {
  if (process.platform !== 'win32' || !Object.prototype.hasOwnProperty.call(CONTROL_COLORS, tone)) return false;
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    mainWindow.setTitleBarOverlay(controlsOverlay(tone));
    return true;
  } catch {
    return false;
  }
}

let mainWindow = null;
let splashWindow = null;
let appReadyHandler = null;
let isAppQuitting = false;

app.on('before-quit', () => {
  isAppQuitting = true;
});

function notifyAppReady() {
  if (typeof appReadyHandler === 'function') {
    appReadyHandler();
  }
}

/**
 * Résout le chemin ou le NativeImage de l'icône de l'application de façon robuste.
 * @param {string} resourcesPath
 * @param {string} baseDir
 * @param {Function} logToFile
 * @returns {import('electron').NativeImage | string | undefined}
 */
function resolveAppIcon(resourcesPath, baseDir, logToFile) {
  const unpackedIco = path.join(resourcesPath || '', 'app.asar.unpacked', 'build', 'icon.ico');
  if (fs.existsSync(unpackedIco)) {
    return unpackedIco;
  }

  const candidates = [
    path.join(baseDir, 'build', 'icon.ico'),
    path.join(baseDir, 'build', 'icon.png'),
    path.join(baseDir, 'public', 'icon.png'),
    path.join(baseDir, 'public', 'logo.png'),
  ];

  for (const c of candidates) {
    if (fs.existsSync(c)) {
      try {
        const img = nativeImage.createFromPath(c);
        if (!img.isEmpty()) {
          return img;
        }
      } catch (err) {
        logToFile('WARN', `[Icon] Erreur lors de la lecture de ${c} : ${err.message}`);
      }
    }
  }

  return undefined;
}

/**
 * Résout le chemin du fichier splash.html.
 * @param {string} resourcesPath
 * @param {string} baseDir
 * @returns {string}
 */
function resolveSplashPath(resourcesPath, baseDir) {
  const candidates = [
    path.join(baseDir, 'public', 'splash.html'),
    path.join(baseDir, 'splash.html'),
    path.join(resourcesPath || '', 'standalone', 'public', 'splash.html'),
    path.join(resourcesPath || '', 'public', 'splash.html'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return c;
    }
  }
  return candidates[0];
}

/**
 * Affiche la fenêtre de démarrage (Splash Screen).
 * @param {object} options
 * @param {string} options.resourcesPath
 * @param {string} options.baseDir
 * @param {Function} options.logToFile
 */
function createSplashWindow({ resourcesPath, baseDir, logToFile }) {
  if (splashWindow && !splashWindow.isDestroyed()) return;

  const appIcon = resolveAppIcon(resourcesPath, baseDir, logToFile);
  const splashOpts = {
    width: 400,
    height: 300,
    frame: false,
    alwaysOnTop: true,
    transparent: false,
    resizable: false,
    show: false,
    backgroundColor: '#081642',
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  };
  if (appIcon) {
    splashOpts.icon = appIcon;
  }

  splashWindow = new BrowserWindow(splashOpts);
  const splashPath = resolveSplashPath(resourcesPath, baseDir);
  const exists = fs.existsSync(splashPath);
  logToFile('INFO', `[Splash] Chargement du splash screen : ${splashPath} (existe: ${exists})`);

  splashWindow.loadFile(splashPath).catch((err) => {
    logToFile('ERROR', `[Splash] Échec de loadFile(${splashPath}) : ${err.message}`);
  });

  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
    }
  });
}

function closeSplashWindow() {
  if (splashWindow && !splashWindow.isDestroyed()) {
    splashWindow.destroy();
    splashWindow = null;
  }
}

/**
 * Second lancement de l'application (instance unique) : remet au premier plan la fenêtre principale,
 * ou le splash si l'application est encore en cours de démarrage.
 * @returns {boolean} vrai si une fenêtre a été trouvée
 */
function focusExistingWindow() {
  const target =
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible()
      ? mainWindow
      : splashWindow && !splashWindow.isDestroyed()
        ? splashWindow
        : mainWindow && !mainWindow.isDestroyed()
          ? mainWindow
          : null;
  if (!target) return false;
  if (target.isMinimized()) target.restore();
  target.show();
  target.focus();
  return true;
}

/**
 * Crée la fenêtre principale avec confinement d'URL strict et fallback UI.
 * @param {object} options
 * @param {number} options.port
 * @param {boolean} options.isDev
 * @param {boolean} options.isServerReady
 * @param {string} options.resourcesPath
 * @param {string} options.baseDir
 * @param {string} options.userDataPath
 * @param {Function} options.logToFile
 * @param {Function} options.waitForServerFn
 * @param {Function} options.scanForDevServerFn
 * @returns {BrowserWindow}
 */
function createMainWindow({
  port,
  isDev,
  isServerReady,
  resourcesPath,
  baseDir,
  userDataPath,
  logToFile,
  waitForServerFn,
  scanForDevServerFn,
}) {
  const appIcon = resolveAppIcon(resourcesPath, baseDir, logToFile);
  const isDark = nativeTheme && nativeTheme.shouldUseDarkColors;
  const winOpts = {
    ...openingSize(screen.getPrimaryDisplay().workAreaSize),
    minWidth: 900,
    minHeight: 600,
    title: 'Facturier — Gestion & Facturation',
    // ADR-0109 : pas de barre de titre sous Windows, la page occupe toute la fenêtre. La bande `.zone-fenetre`
    // (app/globals.css) sert à la déplacer.
    ...(process.platform === 'win32'
      ? { titleBarStyle: 'hidden', titleBarOverlay: controlsOverlay(isDark ? 'light' : 'dark') }
      : {}),
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      preload: path.join(baseDir, 'preload.js'),
      webSecurity: !isDev,
    },
    show: false,
    backgroundColor: isDark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light,
  };
  if (appIcon) {
    winOpts.icon = appIcon;
  }

  mainWindow = new BrowserWindow(winOpts);
  const appUrl = `http://127.0.0.1:${port}`;
  const logPath = path.join(userDataPath, 'main.log');

  let isReadyToShow = false;
  let isContentLoaded = false;
  let isAppShown = false;

  const tryRevealMainWindow = () => {
    if (isAppShown || !mainWindow || mainWindow.isDestroyed()) return;
    if (!isReadyToShow || !isContentLoaded) return;

    isAppShown = true;
    if (splashTimeout) clearTimeout(splashTimeout);
    logToFile(
      'INFO',
      '[UI] Application prête et contenu rendu — transition fluide du splash vers la fenêtre principale.'
    );
    mainWindow.show();
    setTimeout(() => {
      closeSplashWindow();
      if (process.env.OPEN_DEVTOOLS === 'true' && !app.isPackaged && mainWindow && !mainWindow.isDestroyed() && !mainWindow.webContents.isDevToolsOpened()) {
        mainWindow.webContents.openDevTools({ mode: 'detach' });
      }
    }, 250);
  };

  appReadyHandler = () => {
    if (isAppShown) return;
    logToFile('INFO', '[UI] app:report-ready reçu depuis React.');
    isReadyToShow = true;
    isContentLoaded = true;
    tryRevealMainWindow();
  };

  // Plafonnement strict du Splash Screen à 5 secondes (4500ms d'attente max)
  const SPLASH_MAX_MS = 4500;
  const SPLASH_MAX_MS_READY_SERVER = 15000;
  let splashTimeout = null;

  const loadApp = (attempt = 1) => {
    mainWindow.loadURL(appUrl).catch((err) => {
      if (attempt < 3 && !mainWindow.isDestroyed()) {
        logToFile('WARN', `[UI] Tentative loadURL ${attempt}/3 échouée (${err.message}). Nouvelle tentative dans 2.5s...`);
        setTimeout(() => {
          if (mainWindow && !mainWindow.isDestroyed()) {
            loadApp(attempt + 1);
          }
        }, 2500);
        return;
      }
      logToFile('ERROR', `[UI] Échec de mainWindow.loadURL: ${err.message}`);
      const errorHtml = `<!DOCTYPE html>
<html lang="fr">
<head><meta charset="UTF-8"><title>Facturier</title><style>
  :root{color-scheme:light dark;--fond:#f3f6fc;--encre:#0b1533;--gris:#536080;--creux:#e7eeff;--bouton:#1450f5}
  @media (prefers-color-scheme:dark){:root{--fond:#0a1228;--encre:#eef3ff;--gris:#a6b3d3;--creux:#1a2650;--bouton:#2f62f2}}
  body{margin:0;height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;
    background:var(--fond);color:var(--encre);font:400 14px/1.5 'Segoe UI',system-ui,sans-serif;-webkit-app-region:drag}
  h1{margin:0;font-size:20px;letter-spacing:-.02em} p{margin:0;max-width:480px;text-align:center;color:var(--gris)}
  code{max-width:480px;padding:8px 14px;border-radius:10px;background:var(--creux);font:13px/1.4 Consolas,monospace;word-break:break-all}
  button{-webkit-app-region:no-drag;margin-top:8px;height:36px;padding:0 18px;border:0;border-radius:10px;background:var(--bouton);
    color:#fff;font:600 13px 'Segoe UI',system-ui,sans-serif;cursor:pointer}
  button:focus-visible{outline:3px solid var(--bouton);outline-offset:2px} small{color:var(--gris);font-size:12px}
</style></head>
<body>
  <h1>Facturier démarre encore</h1>
  <p>Le service de l'ordinateur n'a pas répondu à temps. Vos données sont intactes. Attendez quelques instants, puis réessayez.</p>
  <code>${err.message}</code>
  <button onclick="window.location.href='${appUrl}'">Réessayer</button>
  <small>Journal : ${logPath}</small>
</body></html>`;
      mainWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(errorHtml)}`);
    });
  };

  if (!isServerReady) {
    createSplashWindow({ resourcesPath, baseDir, logToFile });
    // Démarrage IMMÉDIAT du chargement sans attendre le health check
    logToFile('INFO', `[UI] Chargement immédiat de ${appUrl} (sans warm-up bloquant)`);
    loadApp();

    splashTimeout = setTimeout(() => {
      if (!isAppShown) {
        logToFile('WARN', `[UI] Timeout Splash Screen atteint (${SPLASH_MAX_MS}ms) — Révélation forcée de mainWindow.`);
        isReadyToShow = true;
        isContentLoaded = true;
        // On s'assure d'avoir un fond neutre si la compilation Next.js est en cours
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.setBackgroundColor(isDark ? WINDOW_BACKGROUND.dark : WINDOW_BACKGROUND.light);
        }
        tryRevealMainWindow();
      }
    }, SPLASH_MAX_MS);
  } else {
    loadApp();
    // Production (serveur déjà prêt, splash ouvert par main.js) : filet de sécurité pour que le splash
    // ne reste jamais affiché si l'interface ne signale pas qu'elle est prête (app:report-ready).
    splashTimeout = setTimeout(() => {
      if (!isAppShown) {
        logToFile('WARN', `[UI] Signal de rendu non reçu après ${SPLASH_MAX_MS_READY_SERVER}ms — affichage forcé de la fenêtre principale.`);
        isReadyToShow = true;
        isContentLoaded = true;
        tryRevealMainWindow();
      }
    }, SPLASH_MAX_MS_READY_SERVER);
  }

  mainWindow.once('ready-to-show', () => {
    isReadyToShow = true;
    logToFile('INFO', '[UI] ready-to-show reçu de Chromium.');
    tryRevealMainWindow();
  });

  mainWindow.webContents.once('did-finish-load', () => {
    logToFile('INFO', '[UI] did-finish-load reçu — HTML chargé, attente du rendu React (app:report-ready)...');
    // Ne pas révéler immédiatement la fenêtre ici pour éviter le flash blanc avant hydratation React.
    // La révélation sera déclenchée dès que React envoie app:report-ready (ou par le timeout de garde).
  });

  let retryCount = 0;
  const MAX_RETRIES = 5;
  const crashTimestamps = [];
  const MAX_CRASH_RECOVERIES = 3;
  const CRASH_COOLDOWN_MS = 60000;

  mainWindow.webContents.on('render-process-gone', (_event, details) => {
    if (!details || details.reason === 'clean-exit') return;
    logToFile(
      'ERROR',
      `[UI] render-process-gone détecté (reason: ${details.reason}, exitCode: ${details.exitCode})`
    );
    const now = Date.now();
    while (crashTimestamps.length > 0 && now - crashTimestamps[0] > CRASH_COOLDOWN_MS) {
      crashTimestamps.shift();
    }
    if (crashTimestamps.length < MAX_CRASH_RECOVERIES) {
      crashTimestamps.push(now);
      setTimeout(() => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          logToFile('INFO', `[UI] Reprise automatique du renderer (${crashTimestamps.length}/${MAX_CRASH_RECOVERIES})...`);
          mainWindow.reload();
        }
      }, 1000);
    } else {
      logToFile('ERROR', `[UI] Seuil de crashs renderer atteint (${MAX_CRASH_RECOVERIES}/60s) — arrêt des rechargements automatiques.`);
    }
  });

  mainWindow.webContents.on('did-fail-load', async (_event, errorCode, _desc, validatedURL) => {
    if (!validatedURL || !validatedURL.includes('127.0.0.1')) return;
    if (retryCount >= MAX_RETRIES) {
      logToFile('ERROR', `[UI] Abandon après ${MAX_RETRIES} tentatives de rechargement.`);
      return;
    }

    retryCount++;
    logToFile('WARN', `[UI] did-fail-load (code: ${errorCode}) — tentative ${retryCount}/${MAX_RETRIES} dans 2s...`);
    await new Promise((r) => setTimeout(r, 2000));
    if (!mainWindow || mainWindow.isDestroyed()) return;

    if (isDev && scanForDevServerFn) {
      const foundPort = await scanForDevServerFn();
      if (foundPort && foundPort !== port) {
        mainWindow.loadURL(`http://127.0.0.1:${foundPort}`);
      } else {
        mainWindow.reload();
      }
    } else {
      mainWindow.reload();
    }
  });

  const LOCAL_ORIGIN = `http://127.0.0.1:${port}`;

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith(LOCAL_ORIGIN) || url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
      mainWindow.loadURL(url);
    } else {
      logToFile('WARN', `[Confinement] Pop-up externe bloquée: ${url}`);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(LOCAL_ORIGIN) || url.startsWith('http://localhost') || url.startsWith('http://127.0.0.1')) {
      return;
    }
    if (url.startsWith('data:')) {
      return;
    }
    event.preventDefault();
    logToFile('WARN', `[Confinement] Navigation externe bloquée: ${url}`);
  });

  // ADR-0106 : sans ce gestionnaire, Electron annule la fermeture en silence quand une saisie n'est pas enregistrée
  // (la croix de la fenêtre ne répondait plus). On demande confirmation, « Rester » par défaut.
  mainWindow.webContents.on('will-prevent-unload', (event) => {
    // L'application s'arrête déjà (redémarrage, mise à jour) : le serveur local est coupé, on ne peut plus rester.
    if (isAppQuitting || !mainWindow || mainWindow.isDestroyed()) {
      event.preventDefault();
      return;
    }
    const choice = dialog.showMessageBoxSync(mainWindow, {
      type: 'warning',
      buttons: ['Quitter sans enregistrer', 'Rester'],
      defaultId: 1,
      cancelId: 1,
      noLink: true,
      title: 'Facturier',
      message: 'Des modifications ne sont pas enregistrées.',
      detail: 'Si vous quittez maintenant, elles seront perdues.',
    });
    if (choice === 0) event.preventDefault();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

function getMainWindow() {
  return mainWindow;
}

module.exports = {
  createSplashWindow,
  closeSplashWindow,
  focusExistingWindow,
  createMainWindow,
  getMainWindow,
  setWindowControls,
  resolveAppIcon,
  notifyAppReady,
};
