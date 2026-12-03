/**
 * M08-019 : l'application installée plantait au démarrage (« Cannot find module './main/logging' »),
 * car le dossier `main/` n'était pas déclaré dans `build.files` de package.json (electron-builder).
 * Ce test vérifie que tout fichier chargé par le processus principal est bien embarqué.
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const root = path.resolve(__dirname, '../..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const patterns: string[] = pkg.build.files;

/** Conversion simple d'un motif electron-builder (`**`, `*`) en expression régulière. */
const toRegex = (glob: string) =>
  new RegExp('^' + glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
const included = (rel: string) =>
  patterns.filter((p) => !p.startsWith('!')).some((p) => toRegex(p).test(rel)) &&
  !patterns.filter((p) => p.startsWith('!')).some((p) => toRegex(p.slice(1)).test(rel));

/** Fichiers chargés (récursivement) par require() relatif depuis le point d'entrée Electron. */
function mainProcessFiles(entry: string): string[] {
  const seen = new Set<string>();
  const visit = (rel: string) => {
    if (seen.has(rel)) return;
    seen.add(rel);
    const src = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const m of src.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1]));
      if (!target.endsWith('.js') && !target.endsWith('.json')) target += '.js';
      if (fs.existsSync(path.join(root, target))) visit(target);
    }
  };
  visit(entry);
  return [...seen];
}

describe('M08-019 — fichiers du processus principal embarqués dans l\'installeur', () => {
  it('le point d\'entrée est main.js', () => {
    expect(pkg.main).toBe('main.js');
  });

  it('chaque fichier chargé par main.js et preload.js est couvert par build.files', () => {
    const files = [...mainProcessFiles('main.js'), ...mainProcessFiles('preload.js')];
    expect(files).toEqual(expect.arrayContaining(['main.js', 'main/logging.js', 'main/server.js', 'main/window.js']));
    const manquants = files.filter((f) => !included(f));
    expect(manquants).toEqual([]);
  });
});
