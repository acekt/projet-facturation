/**
 * Mises à jour du poste (ADR-0107) : accord de l'utilisateur avant le téléchargement, arrêt propre de la base avant
 * l'installateur, messages lisibles, et contrôle du paquet avant publication.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createRequire } from 'module';
import { EventEmitter } from 'events';

const require = createRequire(import.meta.url);
const Module = require('module') as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = Module._load;
const updaterPath = path.resolve(__dirname, '../../main/updater.js');
const { inspectStandalone, inspectCloudConfig } = require('../../scripts/verify-standalone.js') as {
  inspectStandalone: (dir: string) => string[];
  inspectCloudConfig: (env: Record<string, string | undefined>) => string[];
};

type Result = { success: boolean; error?: string; updateAvailable?: boolean; status?: string; version?: string; restartWhenReady?: boolean };
type Handler = (event: { senderFrame: unknown }, options?: unknown) => Promise<Result>;

const order: string[] = [];
const sent: { channel: string; data: Record<string, unknown> }[] = [];
const handlers = new Map<string, Handler>();
let autoUpdater: EventEmitter & Record<string, ReturnType<typeof vi.fn>>;
let tmp: string;

const flush = () => new Promise((r) => setTimeout(r, 0));
const call = async (name: string, options?: unknown) => handlers.get(name)!({ senderFrame: {} }, options);

function loadUpdater() {
  delete require.cache[updaterPath];
  Module._load = function (this: unknown, request: string, ...rest: unknown[]) {
    if (request === 'electron-updater') return { autoUpdater };
    if (request === 'electron') {
      return {
        app: { getVersion: () => '1.1.0' },
        ipcMain: { handle: (name: string, fn: Handler) => handlers.set(name, fn) },
      };
    }
    if (request === './server') {
      return { shutdownNextServer: async () => { order.push('arrêt du serveur'); return 'graceful'; } };
    }
    return realLoad.call(this, request, ...rest);
  };
  const mod = require(updaterPath);
  const window = { isDestroyed: () => false, webContents: { send: (channel: string, data: Record<string, unknown>) => sent.push({ channel, data }) } };
  mod.registerUpdaterIpc({ validateSender: () => true, isDev: false, logToFile: () => {} });
  mod.setupAutoUpdater({ getMainWindow: () => window, isDev: false, logToFile: () => {} });
  return mod as { describeUpdateError: (e: unknown) => string; plainReleaseNotes: (n: unknown) => string | null };
}

beforeEach(() => {
  order.length = 0;
  sent.length = 0;
  handlers.clear();
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'maj-'));
  autoUpdater = Object.assign(new EventEmitter(), {
    checkForUpdates: vi.fn(async () => null),
    downloadUpdate: vi.fn(async () => []),
    quitAndInstall: vi.fn(() => { order.push('installateur'); }),
  }) as unknown as typeof autoUpdater;
});

afterEach(() => {
  Module._load = realLoad;
  fs.rmSync(tmp, { recursive: true, force: true });
});

describe('Téléchargement', () => {
  it('ne télécharge rien au démarrage, et garde la version trouvée pour l’écran ouvert ensuite', async () => {
    loadUpdater();
    autoUpdater.emit('checking-for-update');
    autoUpdater.emit('update-available', { version: '1.2.0', releaseNotes: '<p>Corrections</p>', files: [{ size: 180_000_000 }] });
    await flush();
    expect(autoUpdater.checkForUpdates).toHaveBeenCalledTimes(1);
    expect(autoUpdater.downloadUpdate).not.toHaveBeenCalled();
    expect(await call('updater:state')).toMatchObject({ status: 'available', version: '1.2.0', releaseNotes: 'Corrections', size: 180_000_000 });
  });

  it('un clic télécharge, puis signale à l’écran que le redémarrage a été demandé', async () => {
    loadUpdater();
    autoUpdater.emit('update-available', { version: '1.2.0' });
    expect(await call('updater:download', { restartWhenReady: true })).toEqual({ success: true });
    autoUpdater.emit('download-progress', { percent: 42 });
    expect(await call('updater:state')).toMatchObject({ status: 'downloading', percent: 42, version: '1.2.0' });
    autoUpdater.emit('update-downloaded', { version: '1.2.0', downloadedFile: 'x' });
    expect(sent.at(-1)).toMatchObject({ channel: 'updater:status', data: { status: 'downloaded', restartWhenReady: true } });
    expect(order).toEqual([]); // l'écran vérifie d'abord qu'aucune saisie n'est en cours
  });

  it('n’installe jamais à la fermeture : un ordinateur éteint juste après perdrait l’application', () => {
    loadUpdater();
    expect(autoUpdater.autoInstallOnAppQuit).toBe(false);
    expect(autoUpdater.autoDownload).toBe(false);
  });

  it('« Plus tard » annule le redémarrage demandé', async () => {
    loadUpdater();
    autoUpdater.emit('update-available', { version: '1.2.0' });
    await call('updater:download', { restartWhenReady: true });
    autoUpdater.emit('update-downloaded', { version: '1.2.0', downloadedFile: 'x' });
    await call('updater:postpone');
    expect(await call('updater:state')).toMatchObject({ status: 'downloaded', restartWhenReady: false });
  });

  it('une nouvelle vérification n’efface pas un téléchargement en cours ou terminé', async () => {
    loadUpdater();
    autoUpdater.emit('update-available', { version: '1.2.0' });
    await call('updater:download');
    autoUpdater.checkForUpdates.mockClear();
    expect(await call('updater:check')).toMatchObject({ success: true, updateAvailable: true });
    expect(autoUpdater.checkForUpdates).not.toHaveBeenCalled();
  });

  it('hors ligne au démarrage : aucun message ; vérification demandée : message lisible', async () => {
    loadUpdater();
    autoUpdater.emit('checking-for-update');
    autoUpdater.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED'));
    expect(await call('updater:state')).toEqual({ status: 'idle' });

    autoUpdater.checkForUpdates.mockImplementationOnce(async () => {
      const err = new Error('net::ERR_INTERNET_DISCONNECTED');
      autoUpdater.emit('checking-for-update');
      autoUpdater.emit('error', err);
      throw err;
    });
    expect((await call('updater:check')).error).toMatch(/Connexion Internet/);
    expect(await call('updater:state')).toMatchObject({ status: 'error' });
  });

  it('une coupure pendant le téléchargement laisse la version proposée', async () => {
    loadUpdater();
    autoUpdater.emit('update-available', { version: '1.2.0' });
    autoUpdater.downloadUpdate.mockRejectedValueOnce(new Error('net::ERR_CONNECTION_RESET'));
    expect((await call('updater:download', { restartWhenReady: true })).success).toBe(false);
    expect(await call('updater:state')).toMatchObject({ status: 'error', version: '1.2.0', restartWhenReady: false });
  });
});

describe('Installation', () => {
  it('ferme la base avant de lancer l’installateur', async () => {
    loadUpdater();
    const file = path.join(tmp, 'Facturier-Setup-1.2.0.exe');
    fs.writeFileSync(file, 'x');
    autoUpdater.emit('update-downloaded', { version: '1.2.0', downloadedFile: file });
    await flush();
    expect(order).toEqual([]); // rien n'est interrompu sans demande
    expect(await call('updater:install')).toEqual({ success: true });
    expect(order).toEqual(['arrêt du serveur', 'installateur']);
    expect(sent.at(-1)).toMatchObject({ data: { status: 'installing', version: '1.2.0' } });
  });

  it('n’arrête pas l’application si l’installateur a disparu (antivirus, nettoyage)', async () => {
    loadUpdater();
    autoUpdater.emit('update-downloaded', { version: '1.2.0', downloadedFile: path.join(tmp, 'absent.exe') });
    const res = await call('updater:install');
    expect(res.success).toBe(false);
    expect(res.error).toMatch(/Relancez le téléchargement/);
    expect(order).toEqual([]);
    expect(await call('updater:state')).toMatchObject({ status: 'error', version: '1.2.0' }); // le bouton propose de réessayer
  });
});

describe('Messages', () => {
  it('traduit les erreurs techniques', async () => {
    const { describeUpdateError } = loadUpdater();
    expect(describeUpdateError(new Error('net::ERR_INTERNET_DISCONNECTED'))).toMatch(/Connexion Internet/);
    expect(describeUpdateError(new Error('sha512 checksum mismatch, expected a, got b'))).toMatch(/n'a pas été installé/);
    expect(describeUpdateError(new Error('HttpError: 404 "method: GET url: https://…/latest.yml"'))).not.toMatch(/404|latest\.yml/);
  });

  it('affiche les notes GitHub sans balises', () => {
    const { plainReleaseNotes } = loadUpdater();
    expect(plainReleaseNotes('<ul>\n<li>Avoirs &amp; devis</li>\n<li>Stock</li>\n</ul>')).toBe('Avoirs & devis\nStock');
    expect(plainReleaseNotes(null)).toBeNull();
  });
});

describe('Contrôle du paquet avant publication', () => {
  const write = (rel: string) => {
    const f = path.join(tmp, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'x');
  };
  const complete = () => ['server.js', '.next/BUILD_ID', 'node_modules/next/package.json', 'node_modules/better-sqlite3/build/Release/better_sqlite3.node'].forEach(write);

  it('accepte un paquet complet et sans données', () => {
    complete();
    expect(inspectStandalone(tmp)).toEqual([]);
  });

  it.each(['data/database.sqlite', 'data/database.sqlite-wal', 'apps/desktop/facturier.db', '.env.local', 'apps/desktop/.env'])('refuse %s', (rel) => {
    complete();
    write(rel);
    expect(inspectStandalone(tmp)).toHaveLength(1);
  });

  it('refuse un paquet sans le moteur de base de données', () => {
    complete();
    fs.rmSync(path.join(tmp, 'node_modules/better-sqlite3'), { recursive: true });
    expect(inspectStandalone(tmp)[0]).toMatch(/better_sqlite3\.node/);
  });

  it('exige une vraie adresse Supabase pour publier', () => {
    expect(inspectCloudConfig({})).toHaveLength(2);
    expect(inspectCloudConfig({ NEXT_PUBLIC_SUPABASE_URL: 'https://votre-projet.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k'.repeat(40) })).toHaveLength(1);
    expect(inspectCloudConfig({ NEXT_PUBLIC_SUPABASE_URL: 'https://abc.supabase.co', NEXT_PUBLIC_SUPABASE_ANON_KEY: 'k'.repeat(40) })).toEqual([]);
  });
});
