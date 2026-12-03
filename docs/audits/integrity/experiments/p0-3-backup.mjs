#!/usr/bin/env node
/**
 * EXPÉRIENCE DE PREFLIGHT — Mission 06, P0-3. Ne fait pas partie de l'application.
 * Bases TEMPORAIRES uniquement (dossier passé en argument, marqué par un fichier témoin).
 *
 * Compare, sur une base en mode WAL dont des transactions ne sont pas encore reportées
 * dans le fichier principal :
 *   A. fs.copyFileSync du seul fichier .sqlite (méthode actuelle de main/backup.js)
 *   B. API backup() de better-sqlite3 (méthode de lib/backup.ts, non branchée)
 *   C. VACUUM INTO
 * puis : sauvegarde pendant des écritures concurrentes (autre processus), arrêt brutal
 * d'un processus écrivain, restauration, et conservation de la date du fichier copié.
 *
 * Usage : node p0-3-backup.mjs <dossier-temporaire>
 */
import fs from 'node:fs';
import path from 'node:path';
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');
const self = fileURLToPath(import.meta.url);

// ── Mode « écrivain » (processus enfant) ───────────────────────────────────
if (process.argv[2] === '--writer') {
  const [, , , file, count, mode] = process.argv;
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('wal_autocheckpoint = 0');
  const ins = db.prepare('INSERT INTO ventes (libelle, montant) VALUES (?, ?)');
  if (mode === 'burst') {
    let i = 0;
    const tick = () => { db.transaction(() => { for (let k = 0; k < 50; k++) ins.run('concurrente-' + (i++), 1000); })(); if (i < Number(count)) setImmediate(tick); else { process.send?.({ done: i }); db.close(); } };
    tick();
  } else {
    db.transaction(() => { for (let i = 0; i < Number(count); i++) ins.run('avant-arret-brutal-' + i, 2500); })();
    process.send?.({ ready: true }); // puis attend d'être tué, sans checkpoint ni close
    setInterval(() => {}, 1000);
  }
} else {
  const dir = path.resolve(process.argv[2] || '');
  if (!process.argv[2]) { console.error('Usage: node p0-3-backup.mjs <dossier-temporaire>'); process.exit(2); }
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.cree-par-mission-06'), 'Dossier créé par l’expérience P0-3 de la mission 06.\n');
  const f = (n) => path.join(dir, n);
  for (const n of fs.readdirSync(dir)) if (n.endsWith('.sqlite') || n.endsWith('-wal') || n.endsWith('-shm')) throw new Error('Dossier non vide, refus : ' + n);

  const out = {};
  const count = (file) => { const d = new Database(file, { readonly: true }); const r = d.prepare('SELECT COUNT(*) n, COALESCE(SUM(montant),0) s FROM ventes').get(); const ic = d.pragma('integrity_check', { simple: true }); d.close(); return { lignes: r.n, somme: r.s, integrite: ic }; };

  // 1. Base WAL : 1 000 lignes reportées dans le fichier principal, puis 500 restées dans le WAL
  const src = f('source.sqlite');
  const db = new Database(src);
  db.pragma('journal_mode = WAL');
  db.pragma('wal_autocheckpoint = 0');
  db.exec('CREATE TABLE ventes (id INTEGER PRIMARY KEY, libelle TEXT, montant INTEGER)');
  const ins = db.prepare('INSERT INTO ventes (libelle, montant) VALUES (?, ?)');
  db.transaction(() => { for (let i = 0; i < 1000; i++) ins.run('reportee-' + i, 1000); })();
  db.pragma('wal_checkpoint(TRUNCATE)');
  db.transaction(() => { for (let i = 0; i < 500; i++) ins.run('dans-le-wal-' + i, 1000); })();
  out.source = { attendu: 1500, ...(() => { const r = db.prepare('SELECT COUNT(*) n FROM ventes').get(); return { lignesVues: r.n }; })(), tailleWal: fs.statSync(src + '-wal').size };

  // A. Copie du seul fichier principal (méthode actuelle)
  fs.copyFileSync(src, f('A-copie-fichier.sqlite'));
  out.A_copieFichier = count(f('A-copie-fichier.sqlite'));
  // B. API backup()
  await db.backup(f('B-api-backup.sqlite'));
  out.B_apiBackup = count(f('B-api-backup.sqlite'));
  // C. VACUUM INTO
  db.exec(`VACUUM INTO '${f('C-vacuum-into.sqlite').replace(/'/g, "''")}'`);
  out.C_vacuumInto = count(f('C-vacuum-into.sqlite'));

  // 2. Sauvegarde pendant des écritures concurrentes d'un AUTRE processus
  const writer = fork(self, ['--writer', src, '20000', 'burst'], { stdio: 'ignore' });
  const doneWriting = new Promise((r) => writer.on('message', (m) => m.done && r(m.done)));
  await new Promise((r) => setTimeout(r, 30));
  const t0 = Date.now();
  await db.backup(f('D-backup-concurrent.sqlite'));
  const dureeBackup = Date.now() - t0;
  const ecrits = await doneWriting;
  out.D_backupPendantEcritures = { ...count(f('D-backup-concurrent.sqlite')), ecrituresConcurrentes: ecrits, dureeMs: dureeBackup };
  db.close();

  // 3. Arrêt brutal d'un processus écrivain (aucun checkpoint, aucune fermeture)
  const killer = fork(self, ['--writer', src, '300', 'crash'], { stdio: 'ignore' });
  await new Promise((r) => killer.on('message', (m) => m.ready && r()));
  killer.kill('SIGKILL');
  await new Promise((r) => killer.on('exit', r));
  fs.copyFileSync(src, f('E-copie-apres-arret-brutal.sqlite'));
  out.E_copieFichierApresArretBrutal = count(f('E-copie-apres-arret-brutal.sqlite'));
  const recovered = new Database(src); // l'ouverture rejoue le WAL : la base vivante n'a rien perdu
  out.E_baseVivanteApresArretBrutal = { lignes: recovered.prepare('SELECT COUNT(*) n FROM ventes').get().n };
  await recovered.backup(f('F-backup-apres-arret-brutal.sqlite'));
  recovered.close();
  out.F_backupApresArretBrutal = count(f('F-backup-apres-arret-brutal.sqlite'));

  // 4. Restauration dans un autre emplacement et comparaison
  fs.mkdirSync(f('restauration'), { recursive: true });
  fs.copyFileSync(f('F-backup-apres-arret-brutal.sqlite'), f('restauration/restauree.sqlite'));
  const live = new Database(src, { readonly: true });
  const ref = live.prepare("SELECT COUNT(*) n, SUM(montant) s, SUM(id) k FROM ventes").get();
  live.close();
  const rest = new Database(f('restauration/restauree.sqlite'), { readonly: true });
  const got = rest.prepare("SELECT COUNT(*) n, SUM(montant) s, SUM(id) k FROM ventes").get();
  out.G_restauration = { identiqueALaSource: ref.n === got.n && ref.s === got.s && ref.k === got.k, source: ref, restauree: got, integrite: rest.pragma('integrity_check', { simple: true }) };
  rest.close();

  // 5. Rotation : la copie conserve-t-elle la date de modification de la source ?
  const old = new Date(Date.now() - 10 * 86400000);
  fs.utimesSync(f('B-api-backup.sqlite'), old, old);
  fs.copyFileSync(f('B-api-backup.sqlite'), f('H-copie-date.sqlite'));
  out.H_dateConserveeParLaCopie = Math.abs(fs.statSync(f('H-copie-date.sqlite')).mtimeMs - old.getTime()) < 2000;

  fs.writeFileSync(f('results-p0-3-backup.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out, null, 2));
}
