#!/usr/bin/env node
/**
 * OUTIL D'AUDIT — Mission 05 (performance). Ne fait pas partie de l'application.
 *
 * Analyse en lecture seule du journal Electron `userData/main.log` :
 * découpe en sessions (ligne « Démarrage — mode: »), calcule les durées de
 * démarrage et recense les incidents. N'écrit rien ; n'affiche aucun chemin
 * ni contenu métier (seulement des horodatages, des durées et des compteurs).
 *
 * Usage : node analyze-electron-log.mjs <chemin/main.log> [--json]
 */
import fs from 'node:fs';

const file = process.argv[2];
if (!file) {
  console.error('Usage: node analyze-electron-log.mjs <main.log> [--json]');
  process.exit(2);
}
const asJson = process.argv.includes('--json');
const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
const TS = /^\[(\d{4}-\d{2}-\d{2}T[\d:.]+Z)\] \[(\w+)\] (.*)$/;

const MARKERS = {
  detect: /\[Dev\] Serveur Next\.js détecté/,
  healthStart: /\[Health\] Démarrage du polling/,
  healthReady: /\[Health\] Serveur Next\.js prêt/,
  precompileDone: /Pré-compilation Next\.js terminée/,
  didFinishLoad: /did-finish-load reçu/,
  readyToShow: /ready-to-show reçu/,
  reportReady: /app:report-ready reçu/,
  visible: /Application prête et contenu rendu|ready-to-show reçu — permutation|Timeout de garde .* révélation|Timeout Splash Screen atteint/,
};
const INCIDENTS = {
  didFailLoad: /did-fail-load/,
  reloadAbandon: /Abandon après \d+ tentatives/,
  loadUrlFailed: /Échec de mainWindow\.loadURL/,
  rendererOom: /render-process-gone détecté \(reason: oom/,
  rendererGone: /render-process-gone détecté/,
  healthTimeout: /Health check timeout/,
  forcedReveal: /Timeout de garde .* révélation|Timeout Splash Screen atteint/,
  nextExitError: /\[Next\.js Exit\] Code: /,
  nextExitClean: /\[Next\.js Exit\] Arrêt propre/,
};

const sessions = [];
let cur = null;
for (const raw of lines) {
  const m = TS.exec(raw);
  if (!m) continue;
  const [, iso, , msg] = m;
  const t = Date.parse(iso);
  if (/^Démarrage — mode: /.test(msg)) {
    cur = {
      start: iso,
      t0: t,
      mode: /PRODUCTION/.test(msg) ? 'production' : 'dev',
      marks: {},
      incidents: Object.fromEntries(Object.keys(INCIDENTS).map((k) => [k, 0])),
      incidentTimes: [],
      nextVersion: null,
      lastTs: t,
    };
    sessions.push(cur);
    continue;
  }
  if (!cur) continue;
  cur.lastTs = t;
  for (const [k, re] of Object.entries(MARKERS)) {
    if (re.test(msg) && cur.marks[k] === undefined) cur.marks[k] = t - cur.t0;
  }
  for (const [k, re] of Object.entries(INCIDENTS)) {
    if (re.test(msg)) {
      cur.incidents[k] += 1;
      if (k !== 'didFailLoad') cur.incidentTimes.push({ type: k, at: iso, sinceStartS: +((t - cur.t0) / 1000).toFixed(1) });
    }
  }
  const v = /▲ Next\.js ([\d.]+)/.exec(msg);
  if (v) cur.nextVersion = v[1];
}

function pct(values, p) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}
function stats(values) {
  const v = values.filter((x) => typeof x === 'number');
  if (!v.length) return { n: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / v.length;
  const r = (x) => (x === null ? null : +(x / 1000).toFixed(2));
  return { n: v.length, moyenne_s: r(mean), p50_s: r(pct(v, 50)), p90_s: r(pct(v, 90)), p95_s: r(pct(v, 95)), max_s: r(Math.max(...v)), min_s: r(Math.min(...v)) };
}

const out = { fichier_lignes: lines.length, sessions: sessions.length, periode: sessions.length ? [sessions[0].start, sessions.at(-1).start] : null, parMode: {} };
for (const mode of ['production', 'dev']) {
  const ss = sessions.filter((s) => s.mode === mode);
  // « Serveur déjà chaud » en dev : health prêt en moins d'1 s après détection
  const warm = ss.filter((s) => s.marks.healthReady !== undefined && s.marks.healthStart !== undefined && s.marks.healthReady - s.marks.healthStart < 1000);
  const cold = ss.filter((s) => s.marks.healthReady !== undefined && s.marks.healthStart !== undefined && s.marks.healthReady - s.marks.healthStart >= 1000);
  const totals = Object.fromEntries(Object.keys(INCIDENTS).map((k) => [k, ss.reduce((a, s) => a + s.incidents[k], 0)]));
  out.parMode[mode] = {
    sessions: ss.length,
    versionsNext: [...new Set(ss.map((s) => s.nextVersion).filter(Boolean))],
    demarrage_vers_healthPret: stats(ss.map((s) => s.marks.healthReady)),
    healthPolling_vers_pret_serveurFroid: stats(cold.map((s) => s.marks.healthReady - s.marks.healthStart)),
    healthPolling_vers_pret_serveurChaud: stats(warm.map((s) => s.marks.healthReady - s.marks.healthStart)),
    demarrage_vers_precompilationTerminee: stats(ss.map((s) => s.marks.precompileDone)),
    demarrage_vers_didFinishLoad: stats(ss.map((s) => s.marks.didFinishLoad)),
    demarrage_vers_readyToShow: stats(ss.map((s) => s.marks.readyToShow)),
    demarrage_vers_reactPret: stats(ss.map((s) => s.marks.reportReady)),
    demarrage_vers_fenetreVisible: stats(ss.map((s) => s.marks.visible)),
    sessionsSansReactPret: ss.filter((s) => s.marks.reportReady === undefined).length,
    incidents: totals,
    sessionsAvecIncident: ss.filter((s) => s.incidents.reloadAbandon || s.incidents.rendererGone || s.incidents.loadUrlFailed || s.incidents.nextExitError).length,
  };
}
out.chronologieIncidents = sessions.flatMap((s) => s.incidentTimes.map((i) => ({ mode: s.mode, ...i })));

if (asJson) {
  console.log(JSON.stringify(out, null, 2));
} else {
  console.log(`Sessions: ${out.sessions} | période: ${out.periode?.join(' → ')}`);
  for (const [mode, d] of Object.entries(out.parMode)) {
    console.log(`\n== ${mode} (${d.sessions} sessions, Next ${d.versionsNext.join(', ') || '?'})`);
    for (const [k, v] of Object.entries(d)) {
      if (k === 'sessions' || k === 'versionsNext') continue;
      console.log(`  ${k}: ${JSON.stringify(v)}`);
    }
  }
  const byType = {};
  for (const i of out.chronologieIncidents) (byType[i.type] ||= []).push(`${i.at.slice(0, 16)}Z(+${i.sinceStartS}s,${i.mode})`);
  console.log('\n== Chronologie des incidents');
  for (const [k, v] of Object.entries(byType)) console.log(`  ${k} (${v.length}): ${v.join(' ; ')}`);
}
