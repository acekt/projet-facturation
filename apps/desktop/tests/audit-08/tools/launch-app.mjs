/**
 * OUTIL D'AUDIT — Mission 08. Ne fait pas partie de l'application.
 *
 * Lance `next dev --webpack` sur une base TEMPORAIRE, avec un environnement neutralisé :
 *  - TEST_DB_PATH dans AUDIT08_DIR (marqueur `.cree-par-mission-08`), jamais dans apps/desktop/data ;
 *  - secrets factices ; Supabase pointé vers 127.0.0.1:9 (injoignable) ; clés IA et SMTP VIDES.
 *    Les valeurs vides sont transmises par Node : `process.env` prime sur `.env.local`
 *    (documentation Next 16.4, « Environment Variable Load Order »), et une valeur vide n'est
 *    pas remplacée (@next/env ne complète que les variables `undefined`) ;
 *  - garde-fou réseau préchargé (tools/net-guard.cjs) : aucune connexion hors de la machine.
 *
 * Arrêt : créer le fichier <AUDIT08_DIR>/STOP. Le lanceur arrête alors SON serveur (arbre de
 * processus enfant) et se termine. Il ne touche à aucun autre processus.
 *
 * Usage : node tests/audit-08/tools/launch-app.mjs --dir <AUDIT08_DIR> [--port 3108] [--db app.sqlite]
 */
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const appRoot = path.resolve(here, '../../..');
const realDataDir = path.join(appRoot, 'data');
const require = createRequire(import.meta.url);

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
};

const auditDir = path.resolve(arg('dir', process.env.AUDIT08_DIR || ''));
const port = String(arg('port', '3108'));
const dbName = arg('db', 'app.sqlite');
if (!process.argv.includes('--dir') && !process.env.AUDIT08_DIR) throw new Error('--dir obligatoire');
if (auditDir.toLowerCase().startsWith(realDataDir.toLowerCase())) throw new Error(`Refus : ${auditDir} est dans ${realDataDir}`);

fs.mkdirSync(auditDir, { recursive: true });
const marker = path.join(auditDir, '.cree-par-mission-08');
if (!fs.existsSync(marker)) fs.writeFileSync(marker, `Dossier créé par le lanceur de la mission 08 le ${new Date().toISOString()}\n`);
const stopFile = path.join(auditDir, 'STOP');
if (fs.existsSync(stopFile)) fs.unlinkSync(stopFile); // fichier de commande de ce lanceur uniquement

const dbPath = path.join(auditDir, dbName);
const netLog = path.join(auditDir, 'network-guard.jsonl');
// NODE_OPTIONS interprète « \ » comme un échappement : chemin en « / », accepté par Node sous Windows.
const guard = path.join(here, 'net-guard.cjs').split(path.sep).join('/');

const env = {
  ...process.env,
  NODE_ENV: 'development',
  NODE_OPTIONS: `--max-old-space-size=2560 --require "${guard}"`,
  AUDIT08_NETLOG: netLog,
  TEST_DB_PATH: dbPath,
  SESSION_SECRET: 'audit08-app-session-secret-0123456789abcdef012345',
  PASSWORD_SALT: 'audit08-app-password-salt-0123456789',
  NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:9',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'audit08-anon-key-factice',
  NEXT_PUBLIC_POWERSYNC_URL: '',
  GEMINI_API_KEY: '',
  NEXT_PUBLIC_GEMINI_API_KEY: '',
  GEMINI_MODEL: '',
  OPENAI_API_KEY: '',
  SMTP_HOST: '',
  SMTP_PORT: '',
  SMTP_USER: '',
  SMTP_PASS: '',
  SMTP_PASSWORD: '',
  SMTP_SECURE: '',
  SMTP_FROM: '',
  SMTP_FROM_EMAIL: '',
  MAIL_HOST: '',
  MAIL_PORT: '',
  MAIL_USER: '',
  MAIL_PASS: '',
  MAIL_FROM: '',
  FACTURIER_DEVICE_PREFIX: '',
  NEXT_TELEMETRY_DISABLED: '1',
};
delete env.ELECTRON_USERDATA_PATH;
delete env.DB_FILE_NAME;

const log = fs.createWriteStream(path.join(auditDir, 'next-dev.log'), { flags: 'a' });
const nextBin = require.resolve('next/dist/bin/next');
const child = spawn(process.execPath, [nextBin, 'dev', '--webpack', '--port', port], { cwd: appRoot, env, windowsHide: true });

fs.writeFileSync(
  path.join(auditDir, 'launch.json'),
  JSON.stringify({ startedAt: new Date().toISOString(), launcherPid: process.pid, serverPid: child.pid, port, dbPath, netLog, appRoot }, null, 2),
);
console.log(`[audit-08] serveur pid=${child.pid} port=${port} base=${dbPath}`);

const pipe = (stream) =>
  stream.on('data', (chunk) => {
    log.write(chunk);
    process.stdout.write(chunk);
  });
pipe(child.stdout);
pipe(child.stderr);

function stopTree(reason) {
  console.log(`[audit-08] arrêt demandé (${reason}) : arbre du pid ${child.pid}`);
  try {
    if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else child.kill('SIGTERM');
  } catch {
    /* déjà terminé */
  }
}

const timer = setInterval(() => {
  if (fs.existsSync(stopFile)) {
    clearInterval(timer);
    stopTree('fichier STOP');
  }
}, 500);

child.on('exit', (code, signal) => {
  clearInterval(timer);
  const line = `[audit-08] serveur terminé code=${code} signal=${signal} à ${new Date().toISOString()}\n`;
  log.write(line);
  process.stdout.write(line);
  log.end(() => process.exit(0));
});
