/**
 * M08-023 : l'application installée affichait l'assistant de configuration au lieu de la connexion, alors que
 * sa base locale contenait les comptes et les données. `/login` et `/setup` lisaient la base (better-sqlite3,
 * synchrone) pendant le pré-rendu de `next build`, sur la base de construction vide : `/login` était figée en
 * redirection 307 vers `/setup`, et `/setup` en formulaire.
 *
 * Règle vérifiée : toute page, mise en page ou template de `app/` qui lit la base appelle d'abord une API de
 * requête (`connection()`, `cookies()`, `headers()` ou `getSession()`), afin que la lecture se fasse à la
 * requête réelle, sur la base du poste.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const appDir = path.resolve(__dirname, '../../app');
const SEGMENT_FILES = /^(page|layout|template|default|not-found)\.tsx?$/;
const READS_DB = /from ['"]@\/lib\/(db|repositories\/[^'"]+|services\/[^'"]+)['"]/;
const REQUEST_API = /await\s+(connection|cookies|headers|getSession)\(\)/;

function segmentFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return segmentFiles(full);
    return SEGMENT_FILES.test(e.name) ? [full] : [];
  });
}

describe('M08-023 — aucune lecture de base pendant le pré-rendu', () => {
  it('les pages de connexion et de configuration attendent la requête réelle', () => {
    for (const rel of ['login/page.tsx', 'setup/page.tsx']) {
      const src = fs.readFileSync(path.join(appDir, rel), 'utf8');
      const firstRequestApi = src.search(REQUEST_API);
      const firstDbRead = src.indexOf('SetupService.isInitialized()');
      expect(firstRequestApi, rel).toBeGreaterThan(-1);
      expect(firstRequestApi, rel).toBeLessThan(firstDbRead);
    }
  });

  it('tout segment de app/ qui lit la base appelle une API de requête', () => {
    const fautifs = segmentFiles(appDir)
      .filter((f) => READS_DB.test(fs.readFileSync(f, 'utf8')))
      .filter((f) => !REQUEST_API.test(fs.readFileSync(f, 'utf8')))
      .map((f) => path.relative(appDir, f).replace(/\\/g, '/'));
    expect(fautifs).toEqual([]);
  });
});
