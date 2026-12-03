/**
 * M08-021 : l'application installée a affiché le serveur `next dev` (et sa base de développement)
 * parce que son propre serveur avait planté et que le contrôle de santé acceptait n'importe quel
 * serveur répondant sur le port. `waitForServer` accepte désormais `assertAlive`, appelée avant
 * chaque sonde et après une réponse positive : un serveur étranger n'est plus jamais accepté.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest';
import http from 'http';
import type { AddressInfo } from 'net';
import { createRequire } from 'module';

vi.mock('electron', () => ({ utilityProcess: {} }));
const require = createRequire(import.meta.url);

let foreign: http.Server;
let baseUrl = '';

beforeAll(async () => {
  // Serveur « étranger » qui répond comme un Facturier sain (cas de `next dev`).
  foreign = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(req.url === '/api/health' ? JSON.stringify({ status: 'ok' }) : '');
  });
  await new Promise<void>((r) => foreign.listen(0, '127.0.0.1', () => r()));
  baseUrl = `http://127.0.0.1:${(foreign.address() as AddressInfo).port}`;
});
afterAll(() => new Promise<void>((r) => foreign.close(() => r())));

async function loadWaitForServer() {
  const electronStub = require.resolve('electron');
  require.cache[electronStub] = { exports: { utilityProcess: {} } } as NodeJS.Module;
  return require('../../main/server').waitForServer as (
    url: string, timeout: number, log: (...a: unknown[]) => void, onTick?: () => void, assertAlive?: () => void
  ) => Promise<void>;
}

describe('M08-021 — le contrôle de santé n\'accepte que le serveur embarqué', () => {
  it('rejette si le serveur embarqué s\'est arrêté, même si un autre serveur répond sur le port', async () => {
    const waitForServer = await loadWaitForServer();
    const assertAlive = () => { throw new Error('arrêté avant d\'être prêt'); };
    await expect(waitForServer(baseUrl, 5000, () => {}, undefined, assertAlive)).rejects.toThrow('arrêté avant d\'être prêt');
  });

  it('rejette si le serveur embarqué s\'arrête pendant la sonde qui réussit', async () => {
    const waitForServer = await loadWaitForServer();
    let calls = 0;
    const assertAlive = () => { calls += 1; if (calls > 1) throw new Error('arrêté pendant la sonde'); };
    await expect(waitForServer(baseUrl, 5000, () => {}, undefined, assertAlive)).rejects.toThrow('arrêté pendant la sonde');
  });

  it('accepte le serveur tant que le processus embarqué est vivant', async () => {
    const waitForServer = await loadWaitForServer();
    await expect(waitForServer(baseUrl, 5000, () => {}, undefined, () => {})).resolves.toBeUndefined();
  });
});
