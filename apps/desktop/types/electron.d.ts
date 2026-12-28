/**
 * Contrat typé du pont Electron exposé par `preload.js` via contextBridge.
 * Doit rester synchronisé avec preload.js (window.electron.*).
 * Optionnel : absent lorsque l'app tourne dans un navigateur classique.
 */

export interface IUpdateStatusPayload {
  status: 'checking' | 'available' | 'not-available' | 'downloaded' | 'error';
  version?: string;
  releaseDate?: string;
  releaseNotes?: string | null;
  error?: string;
}

export interface IUpdateProgressPayload {
  percent: number;
  bytesPerSecond: number;
  total: number;
  transferred: number;
}

export interface IElectronUpdaterBridge {
  check: () => Promise<{ success: boolean; updateAvailable?: boolean; isDev?: boolean; info?: Record<string, unknown>; error?: string }>;
  download: () => Promise<{ success: boolean; error?: string }>;
  install: () => Promise<{ success: boolean; error?: string }>;
  onStatus: (callback: (data: IUpdateStatusPayload) => void) => () => void;
  onProgress: (callback: (data: IUpdateProgressPayload) => void) => () => void;
}

export interface IElectronBridge {
  print: () => Promise<{ success: boolean }>;
  printDocument: (htmlContent: string) => Promise<{ success: boolean; error?: string }>;
  exportPDF: (
    htmlContent: string,
    defaultFilename: string
  ) => Promise<{ saved: boolean; filePath?: string; error?: string }>;
  renderPdfBuffer?: (
    htmlContent: string,
    defaultFilename?: string
  ) => Promise<{ success: boolean; pdfBase64: string; filePath?: string; error?: string }>;
  saveAndRevealPdf?: (payload: {
    pdfBase64?: string;
    pdfFilename?: string;
    textToCopy?: string;
  }) => Promise<{ success: boolean; filePath?: string }>;
  openWhatsAppInApp?: (payload: {
    phone: string;
    message: string;
    pdfBase64?: string;
    pdfFilename?: string;
  }) => Promise<{ success: boolean; filePath?: string }>;
  getVersion: () => Promise<string>;
  /** Redémarre l'application (ADR-0105) : arrêt propre puis relance. */
  relaunch?: () => Promise<{ success: boolean }>;
  getUserDataPath: () => Promise<string>;
  openExternal?: (url: string) => Promise<{ success: boolean } | void>;
  showItemInFolder?: (fullPath: string) => Promise<{ success: boolean } | void>;
  reportAppReady?: () => Promise<{ success: boolean }>;
  platform: 'win32' | 'darwin' | 'linux';
  isElectron: true;
  updater?: IElectronUpdaterBridge;
}

declare global {
  interface Window {
    electron?: IElectronBridge;
  }
}
