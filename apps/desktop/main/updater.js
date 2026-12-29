'use strict';

const { autoUpdater } = require('electron-updater');
const { app, ipcMain } = require('electron');
const fs = require('fs');
const { shutdownNextServer } = require('./server');

/** Installateur téléchargé et vérifié (SHA-512) par electron-updater ; null tant qu'aucun n'est prêt. */
let downloadedInstaller = null;
/** Vérification lancée depuis Paramètres : son échec est affiché. Celui d'une vérification de fond ne l'est pas. */
let manualCheck = false;
let installing = false;

/** Un poste de caisse reste souvent allumé plusieurs jours : la vérification du démarrage ne suffit pas. */
const RECHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** Temps de lecture de « Facturier se ferme, puis se rouvre tout seul » : sinon la fenêtre disparaît sans explication. */
const INSTALL_NOTICE_MS = 2500;

/**
 * État de la mise à jour, conservé ici (ADR-0107) : la vérification du démarrage se termine avant que l'écran soit
 * chargé, et l'écran est rechargé à chaque connexion. L'interface le relit par `updater:state`.
 * `version` n'est présent que si une version plus récente existe : c'est lui qui fait apparaître le bouton.
 */
let state = { status: 'idle' };
let findMainWindow = () => null;

function setState(next) {
  state = next;
  const mainWindow = findMainWindow();
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('updater:status', state);
  }
}

/** Téléchargement en cours ou terminé : une nouvelle vérification effacerait cet état. */
const isBusy = () => ['downloading', 'downloaded', 'installing'].includes(state.status);

/** Message lisible par l'utilisateur ; le détail technique reste dans main.log. */
function describeUpdateError(err) {
  const raw = String(err?.message || err || '');
  if (/ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK|ERR_CONNECTION|ERR_PROXY|ERR_TIMED_OUT|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN/i.test(raw)) {
    return 'Connexion Internet indisponible. Facturier continue de fonctionner ; réessayez une fois connecté.';
  }
  if (/sha512 checksum mismatch/i.test(raw)) {
    return "Le fichier téléchargé est incomplet ou altéré : il n'a pas été installé. Relancez le téléchargement.";
  }
  if (/ENOSPC/i.test(raw)) {
    return 'Espace disque insuffisant pour télécharger la mise à jour.';
  }
  return 'Le serveur de mises à jour ne répond pas correctement. Réessayez plus tard.';
}

/** Notes de version en texte simple : GitHub les fournit en HTML. */
function plainReleaseNotes(notes) {
  const raw = Array.isArray(notes) ? notes.map((n) => n?.note || '').join('\n') : String(notes || '');
  const text = raw
    .replace(/<\s*br\s*\/?>|<\/(p|li|h[1-6]|div)>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\n{2,}/g, '\n')
    .trim();
  return text || null;
}

/**
 * Ferme proprement la base, puis lance l'installateur. quitAndInstall() démarre l'installateur AVANT de quitter,
 * et celui-ci force l'arrêt de Facturier après quelques secondes : le serveur local (SQLite) est donc arrêté d'abord.
 */
async function installDownloadedUpdate(logToFile) {
  if (installing) return { success: true };
  if (!downloadedInstaller || !fs.existsSync(downloadedInstaller)) {
    logToFile('WARN', '[AutoUpdater] Installation demandée sans installateur téléchargé.');
    downloadedInstaller = null;
    const error = 'La mise à jour téléchargée est introuvable. Relancez le téléchargement.';
    setState({ ...state, status: 'error', error, restartWhenReady: false });
    return { success: false, error };
  }
  installing = true;
  setState({ ...state, status: 'installing' });
  const [shutdown] = await Promise.all([
    shutdownNextServer(logToFile, { timeoutMs: 5000 }),
    new Promise((resolve) => setTimeout(resolve, INSTALL_NOTICE_MS)),
  ]);
  logToFile('INFO', `[AutoUpdater] Serveur local arrêté (${shutdown}) — lancement de l'installateur.`);
  autoUpdater.quitAndInstall(false, true);
  // Installateur bloqué (antivirus, droits) : Facturier resterait ouvert sans serveur local. On le relance tel quel.
  setTimeout(() => {
    logToFile('ERROR', "[AutoUpdater] L'installateur n'a pas démarré — relance de la version actuelle.");
    app.relaunch();
    app.exit(0);
  }, 15_000).unref();
  return { success: true };
}

/**
 * Configure et initialise l'auto-updater Electron.
 * @param {object} options
 * @param {Function} options.getMainWindow
 * @param {boolean} options.isDev
 * @param {Function} options.logToFile
 */
function setupAutoUpdater({ getMainWindow, isDev, logToFile }) {
  if (isDev) return;

  autoUpdater.logger = {
    info: (msg) => logToFile('INFO', `[AutoUpdater] ${msg}`),
    warn: (msg) => logToFile('WARN', `[AutoUpdater] ${msg}`),
    error: (msg) => logToFile('ERROR', `[AutoUpdater] ${msg}`),
  };

  autoUpdater.autoDownload = false;
  // Jamais à la fermeture : l'installateur efface l'ancien programme avant de copier le nouveau, ce qui peut durer
  // plusieurs minutes. Un ordinateur éteint juste après la fermeture se retrouverait sans Facturier.
  autoUpdater.autoInstallOnAppQuit = false;

  findMainWindow = getMainWindow;

  autoUpdater.on('checking-for-update', () => {
    logToFile('INFO', '[AutoUpdater] Recherche de mises à jour en cours...');
    setState({ ...state, status: 'checking', error: undefined });
  });

  // Rien ne se télécharge ici (ADR-0020) : le bouton « Mettre à jour » de l'application attend l'utilisateur.
  autoUpdater.on('update-available', (info) => {
    logToFile('INFO', `[AutoUpdater] Mise à jour disponible : v${info.version}`);
    setState({
      status: 'available',
      version: info.version,
      releaseDate: info.releaseDate,
      releaseNotes: plainReleaseNotes(info.releaseNotes),
      size: info.files?.[0]?.size,
    });
  });

  autoUpdater.on('update-not-available', () => {
    logToFile('INFO', '[AutoUpdater] Application à jour.');
    setState({ status: 'not-available' });
  });

  autoUpdater.on('error', (err) => {
    logToFile('WARN', `[AutoUpdater] Statut vérification : ${err?.message || err}`);
    if (state.status === 'installing') return; // la relance de secours est déjà programmée
    if (manualCheck || state.status === 'downloading') {
      setState({ ...state, status: 'error', error: describeUpdateError(err), restartWhenReady: false });
    } else if (state.status === 'checking') {
      // Hors ligne pendant une vérification de fond : rien à signaler, une version déjà trouvée reste proposée.
      setState(state.version ? { ...state, status: 'available' } : { status: 'idle' });
    }
  });

  autoUpdater.on('download-progress', (progressObj) => {
    logToFile('INFO', `[AutoUpdater] Progression : ${Math.round(progressObj.percent)}%`);
    state = { ...state, status: 'downloading', percent: progressObj.percent };
    const mainWindow = findMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updater:progress', {
        percent: progressObj.percent,
        bytesPerSecond: progressObj.bytesPerSecond,
        total: progressObj.total,
        transferred: progressObj.transferred,
      });
    }
  });

  // L'écran décide du redémarrage : lui seul sait si une saisie n'est pas enregistrée.
  autoUpdater.on('update-downloaded', (info) => {
    downloadedInstaller = info.downloadedFile || null;
    logToFile('INFO', `[AutoUpdater] Mise à jour v${info.version} téléchargée avec succès.`);
    setState({ ...state, status: 'downloaded', version: info.version, percent: 100 });
  });

  // Hors ligne : l'erreur est journalisée par l'événement 'error', l'application continue.
  const checkInBackground = () => {
    if (!isBusy()) autoUpdater.checkForUpdates().catch(() => {});
  };
  checkInBackground();
  setInterval(checkInBackground, RECHECK_INTERVAL_MS).unref();
}

/**
 * Enregistre les handlers IPC pour le dialogue d'auto-update.
 * @param {object} options
 * @param {Function} options.validateSender
 * @param {boolean} options.isDev
 * @param {Function} options.logToFile
 */
function registerUpdaterIpc({ validateSender, isDev, logToFile }) {
  ipcMain.handle('updater:state', (event) => {
    if (!validateSender(event?.senderFrame)) {
      throw new Error('[IPC:updater:state] Expéditeur non autorisé.');
    }
    return state;
  });

  // « Plus tard » : le bouton reste affiché ; au prochain démarrage, le fichier déjà téléchargé est réutilisé.
  ipcMain.handle('updater:postpone', (event) => {
    if (!validateSender(event?.senderFrame)) {
      throw new Error('[IPC:updater:postpone] Expéditeur non autorisé.');
    }
    setState({ ...state, restartWhenReady: false });
    return { success: true };
  });

  ipcMain.handle('updater:check', async (event) => {
    if (!validateSender(event?.senderFrame)) {
      throw new Error('[IPC:updater:check] Expéditeur non autorisé.');
    }
    if (isDev) {
      logToFile('INFO', '[AutoUpdater] Recherche ignorée en mode développement.');
      return { success: true, isDev: true, message: 'Mode développement : mises à jour désactivées.' };
    }

    if (isBusy()) return { success: true, updateAvailable: true, info: { version: state.version } };

    manualCheck = true;
    try {
      const result = await autoUpdater.checkForUpdates();
      return {
        success: true,
        updateAvailable: Boolean(result?.isUpdateAvailable),
        info: result?.updateInfo,
      };
    } catch (err) {
      logToFile('ERROR', `[AutoUpdater] Échec checkForUpdates: ${err.message}`);
      return { success: false, error: describeUpdateError(err) };
    } finally {
      manualCheck = false;
    }
  });

  ipcMain.handle('updater:download', async (event, options) => {
    if (!validateSender(event?.senderFrame)) {
      throw new Error('[IPC:updater:download] Expéditeur non autorisé.');
    }
    if (isDev) return { success: false, error: 'Non disponible en mode développement' };
    if (state.status === 'downloaded' || state.status === 'installing') return { success: true };
    if (!state.version) return { success: false, error: 'Aucune mise à jour à télécharger.' };
    setState({
      ...state,
      status: 'downloading',
      percent: state.status === 'downloading' ? state.percent : 0,
      error: undefined,
      restartWhenReady: Boolean(options && options.restartWhenReady),
    });
    try {
      await autoUpdater.downloadUpdate();
      return { success: true };
    } catch (err) {
      logToFile('ERROR', `[AutoUpdater] Échec du téléchargement : ${err.message}`);
      const error = describeUpdateError(err);
      if (state.status === 'downloading') setState({ ...state, status: 'error', error, restartWhenReady: false });
      return { success: false, error };
    }
  });

  ipcMain.handle('updater:install', async (event) => {
    if (!validateSender(event?.senderFrame)) {
      throw new Error('[IPC:updater:install] Expéditeur non autorisé.');
    }
    if (isDev) return { success: false, error: 'Non disponible en mode développement' };
    try {
      return await installDownloadedUpdate(logToFile);
    } catch (err) {
      logToFile('ERROR', `[AutoUpdater] Échec de l'installation : ${err.message}`);
      return { success: false, error: describeUpdateError(err) };
    }
  });
}

module.exports = {
  describeUpdateError,
  plainReleaseNotes,
  setupAutoUpdater,
  registerUpdaterIpc,
};
