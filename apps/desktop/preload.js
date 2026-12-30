/**
 * preload.js — Script de Préchargement Electron "Facturier"
 * ==========================================================
 * RÈGLES DE SÉCURITÉ (contextIsolation = true) :
 *  ✅ Exposer uniquement des fonctions sûres via contextBridge
 *  ❌ NE JAMAIS exposer `require`, `process`, `ipcRenderer` brut
 *  ❌ NE JAMAIS exposer __dirname ou des accès système non contrôlés
 *
 * Le renderer accède à ces méthodes via : window.electron.xxx()
 */

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electron', {
  /**
   * Déclenche la boîte de dialogue d'impression native (Ancien système).
   * @returns {Promise<{ success: boolean }>}
   */
  print: () => ipcRenderer.invoke('print-to-pdf'),

  /**
   * Imprime un document spécifique via une fenêtre cachée en envoyant son code HTML.
   * @param {string} htmlContent - Le code HTML complet à imprimer.
   * @returns {Promise<{ success: boolean }>}
   */
  printDocument: (htmlContent) => ipcRenderer.invoke('print-document', htmlContent),

  /**
   * Génère un fichier PDF haute fidélité depuis un HTML complet et ouvre
   * la boîte de dialogue de sauvegarde native pour choisir l'emplacement.
   * @param {string} htmlContent - Le code HTML complet (avec styles inline).
   * @param {string} defaultFilename - Nom de fichier suggéré (ex: "FACTURE_001.pdf").
   * @returns {Promise<{ saved: boolean, filePath?: string }>}
   */
  exportPDF: (htmlContent, defaultFilename) =>
    ipcRenderer.invoke('export-pdf', htmlContent, defaultFilename),

  /**
   * Génère un PDF A4 en mémoire (Base64) et enregistre une copie locale dans Documents/Facturier/Partages.
   * @param {string} htmlContent - Le code HTML complet (avec styles inline).
   * @param {string} defaultFilename - Nom du fichier PDF.
   * @returns {Promise<{ success: boolean, pdfBase64: string, filePath?: string }>}
   */
  renderPdfBuffer: (htmlContent, defaultFilename) =>
    ipcRenderer.invoke('app:render-pdf-buffer', htmlContent, defaultFilename),

  /**
   * Sauvegarde un PDF Base64, copie le texte dans le presse-papiers et révèle le fichier dans l'explorateur.
   * @param {{ pdfBase64?: string, pdfFilename?: string, textToCopy?: string }} payload
   * @returns {Promise<{ success: boolean, filePath?: string }>}
   */
  saveAndRevealPdf: (payload) =>
    ipcRenderer.invoke('app:save-and-reveal-pdf', payload),

  /**
   * Ouvre la messagerie WhatsApp Web directement dans une fenêtre Electron interne dédiée
   * avec session persistante, copie le message et révèle le PDF généré pour glisser-déposer.
   * @param {{ phone: string, message: string, pdfBase64?: string, pdfFilename?: string }} payload
   * @returns {Promise<{ success: boolean, filePath?: string }>}
   */
  openWhatsAppInApp: (payload) =>
    ipcRenderer.invoke('app:open-whatsapp-in-app', payload),

  /**
   * Récupère la version de l'application (depuis package.json via main).
   * @returns {Promise<string>} — ex: "4.0.0"
   */
  getVersion: () => ipcRenderer.invoke('app:get-version'),

  /**
   * Redémarre l'application (arrêt propre puis relance) : utilisé après une restauration de sauvegarde.
   * @returns {Promise<{ success: boolean }>}
   */
  relaunch: () => ipcRenderer.invoke('app:relaunch'),

  /**
   * Récupère le chemin du dossier userData (pour debug dans l'UI Paramètres).
   * @returns {Promise<string>} — ex: "C:\\Users\\User\\AppData\\Roaming\\Facturier"
   */
  getUserDataPath: () => ipcRenderer.invoke('app:get-userData-path'),

  /**
   * Ouvre une URL externe de manière contrôlée (WhatsApp, mailto).
   * @param {string} url - L'URL externe autorisée.
   * @returns {Promise<{ success: boolean }>}
   */
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),

  /**
   * Révèle un fichier dans l'explorateur du système d'exploitation.
   * @param {string} fullPath - Chemin absolu du fichier.
   * @returns {Promise<{ success: boolean }>}
   */
  showItemInFolder: (fullPath) => ipcRenderer.invoke('app:show-item-in-folder', fullPath),

  /**
   * Notifie le processus principal que l'interface React est complètement montée et peinte,
   * permettant une transition fluide et instantanée depuis le splash screen sans flash blanc.
   */
  reportAppReady: () => ipcRenderer.invoke('app:report-ready'),

  /**
   * Accorde les boutons réduire, agrandir et fermer à la page affichée derrière eux (Windows).
   * @param {'light' | 'dark'} tone - `light` sur un fond sombre, `dark` sur un fond clair.
   * @returns {Promise<{ success: boolean }>}
   */
  setWindowControls: (tone) => ipcRenderer.invoke('app:set-window-controls', tone),

  /**
   * Identifiant de la plateforme OS — lecture seule, pas d'invoke réseau.
   * @type {'win32' | 'darwin' | 'linux'}
   */
  platform: process.platform,

  /**
   * Indique si l'app tourne dans Electron (utile pour les composants UI
   * qui adaptent leur comportement Desktop vs. navigateur web).
   */
  isElectron: true,

  /**
   * Gestionnaire de mise à jour logicielle (Auto-Updater).
   */
  updater: {
    check: () => ipcRenderer.invoke('updater:check'),
    getState: () => ipcRenderer.invoke('updater:state'),
    download: (options) => ipcRenderer.invoke('updater:download', options),
    postpone: () => ipcRenderer.invoke('updater:postpone'),
    install: () => ipcRenderer.invoke('updater:install'),
    onStatus: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on('updater:status', listener);
      return () => ipcRenderer.removeListener('updater:status', listener);
    },
    onProgress: (callback) => {
      const listener = (_event, data) => callback(data);
      ipcRenderer.on('updater:progress', listener);
      return () => ipcRenderer.removeListener('updater:progress', listener);
    },
  },
});
