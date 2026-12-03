/**
 * OUTIL D'AUDIT — Mission 08. Ne fait pas partie de l'application.
 *
 * Préchargé dans le serveur de développement (NODE_OPTIONS=--require) par tools/launch-app.mjs.
 * Refuse toute connexion TCP vers une machine autre que la machine locale, et la consigne
 * dans AUDIT08_NETLOG (JSON Lines). Les connexions locales (serveur, HMR, Supabase factice sur
 * 127.0.0.1:9) et les canaux nommés ne sont pas touchés.
 *
 * Effet pour l'application : identique à un poste hors connexion dont les requêtes sont refusées
 * immédiatement. Aucune donnée, même synthétique, ne peut quitter la machine.
 */
'use strict';
const net = require('net');
const fs = require('fs');

const LOG = process.env.AUDIT08_NETLOG;
const LOCAL = /^(localhost|127(\.\d+){3}|::1|::ffff:127(\.\d+){3}|0\.0\.0\.0)$/i;
const original = net.Socket.prototype.connect;

function record(entry) {
  if (!LOG) return;
  try {
    fs.appendFileSync(LOG, `${JSON.stringify({ at: new Date().toISOString(), pid: process.pid, ...entry })}\n`);
  } catch {
    /* journal indisponible : la connexion reste bloquée */
  }
}

net.Socket.prototype.connect = function guardedConnect(...args) {
  let first = args[0];
  if (Array.isArray(first)) first = first[0]; // arguments déjà normalisés par net.connect()
  let host;
  let port;
  let pipe;
  if (first && typeof first === 'object') {
    host = first.host;
    port = first.port;
    pipe = first.path;
  } else if (typeof first === 'string' && Number.isNaN(Number(first))) {
    pipe = first;
  } else {
    port = first;
    host = typeof args[1] === 'string' ? args[1] : undefined;
  }
  if (!pipe) {
    const h = String(host || 'localhost').replace(/^\[|\]$/g, '');
    if (!LOCAL.test(h)) {
      record({ blocked: true, host: h, port: port ?? null });
      const err = new Error(`connexion sortante bloquée par l'audit 08 : ${h}:${port}`);
      err.code = 'ECONNREFUSED';
      process.nextTick(() => this.destroy(err));
      return this;
    }
  }
  return original.apply(this, args);
};

record({ guard: 'installed', argv: process.argv.slice(1, 3) });
