/**
 * OUTIL D'AUDIT — Mission 08. Ne fait pas partie de l'application.
 *
 * Chargé avant CHAQUE fichier de test du harnais (setupFiles), donc avant tout import de `@/lib/db`.
 *
 *  1. Base temporaire : TEST_DB_PATH pointe vers un fichier neuf dans AUDIT08_DIR, unique par fichier
 *     de test. Le dossier porte le marqueur `.cree-par-mission-08` (preuve de création par la mission).
 *     Garde-fou : refus explicite si le chemin tombe dans `apps/desktop/data` (base réelle de dev).
 *  2. Session : `next/headers` est remplacé par un cookie-jar en mémoire ; la signature HMAC
 *     des sessions reste la VRAIE (`@/lib/api/auth`).
 *  3. Réseau : `fetch` est remplacé ; chaque appel est consigné puis échoue comme hors connexion.
 *  4. Base réelle : taille et date de `apps/desktop/data/database.sqlite` et liste de
 *     `apps/desktop/data/backups` sont relevées (sans ouverture) pour prouver qu'elles ne changent pas.
 */
import { vi } from 'vitest';
import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface IAuditFetchCall {
  url: string;
  at: string;
}

export interface IRealDataSnapshot {
  dbExists: boolean;
  dbSize: number | null;
  dbMtimeMs: number | null;
  backupsListingSha256: string | null;
}

export interface IAuditHarnessState {
  auditDir: string;
  dbPath: string;
  realDataDir: string;
  realDataBefore: IRealDataSnapshot;
  jar: Map<string, string>;
  fetchCalls: IAuditFetchCall[];
}

const h = vi.hoisted(() => {
  const jar = new Map<string, string>();
  const cookieStore = {
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name) as string } : undefined),
    getAll: () => [...jar.entries()].map(([name, value]) => ({ name, value })),
    has: (name: string) => jar.has(name),
    set: (nameOrObj: string | { name: string; value: string }, value?: string) => {
      if (typeof nameOrObj === 'string') jar.set(nameOrObj, String(value));
      else jar.set(nameOrObj.name, nameOrObj.value);
    },
    delete: (name: string) => {
      jar.delete(name);
    },
  };
  return { jar, cookieStore };
});

vi.mock('next/headers', () => ({
  cookies: async () => h.cookieStore,
  headers: async () => new Headers(),
}));

export const AUDIT_MARKER = '.cree-par-mission-08';

const realDataDir = path.resolve(__dirname, '../../../data');
const auditDir = path.resolve(process.env.AUDIT08_DIR || path.join(os.tmpdir(), 'facturier-audit-08'));

if (auditDir.toLowerCase().startsWith(realDataDir.toLowerCase())) {
  throw new Error(`[audit-08] Refus : le dossier d'audit ne peut pas être dans ${realDataDir}`);
}

fs.mkdirSync(auditDir, { recursive: true });
const markerPath = path.join(auditDir, AUDIT_MARKER);
if (!fs.existsSync(markerPath)) {
  fs.writeFileSync(markerPath, `Dossier créé par le harnais de la mission 08 le ${new Date().toISOString()}\n`);
}

// AUDIT08_DB_PATH : chemin imposé (préparation d'une base pour l'application), obligatoirement DANS le dossier d'audit.
const fixedDb = process.env.AUDIT08_DB_PATH ? path.resolve(process.env.AUDIT08_DB_PATH) : null;
if (fixedDb && !fixedDb.toLowerCase().startsWith(`${auditDir.toLowerCase()}${path.sep}`)) {
  throw new Error(`[audit-08] Refus : AUDIT08_DB_PATH doit être dans ${auditDir}`);
}
const dbPath = fixedDb ?? path.join(auditDir, `db-${process.pid}-${Date.now()}-${crypto.randomUUID().slice(0, 8)}.sqlite`);
process.env.TEST_DB_PATH = dbPath;
delete process.env.ELECTRON_USERDATA_PATH;

export function snapshotRealData(dir: string): IRealDataSnapshot {
  const dbFile = path.join(dir, 'database.sqlite');
  const backupsDir = path.join(dir, 'backups');
  const stat = fs.existsSync(dbFile) ? fs.statSync(dbFile) : null;
  let listing: string | null = null;
  if (fs.existsSync(backupsDir)) {
    const entries = fs
      .readdirSync(backupsDir)
      .sort()
      .map((name) => {
        const s = fs.statSync(path.join(backupsDir, name));
        return `${name}|${s.size}|${s.mtimeMs}`;
      });
    listing = crypto.createHash('sha256').update(entries.join('\n')).digest('hex');
  }
  return {
    dbExists: stat !== null,
    dbSize: stat ? stat.size : null,
    dbMtimeMs: stat ? stat.mtimeMs : null,
    backupsListingSha256: listing,
  };
}

const fetchCalls: IAuditFetchCall[] = [];
const blockedFetch = async (input: string | URL | Request): Promise<Response> => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  fetchCalls.push({ url, at: new Date().toISOString() });
  throw new TypeError(`fetch failed (réseau coupé par le harnais d'audit 08) : ${url}`);
};
globalThis.fetch = blockedFetch as typeof fetch;

const state: IAuditHarnessState = {
  auditDir,
  dbPath,
  realDataDir,
  realDataBefore: snapshotRealData(realDataDir),
  jar: h.jar,
  fetchCalls,
};

(globalThis as unknown as { __audit08?: IAuditHarnessState }).__audit08 = state;
