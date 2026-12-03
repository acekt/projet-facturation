'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Sauvegarde automatique journalière de la base SQLite avec vérification d'intégrité
 * et politique de rétention des 7 derniers jours glissants.
 * @param {string} userDataPath
 * @param {Function} logToFile
 * @param {boolean} [isDev=false]
 */
function performDailyBackup(userDataPath, logToFile, isDev = false) {
  // Mission 06 (ADR-0089) : Electron ne copie plus la base. Une copie du seul fichier .sqlite perd
  // les transactions encore présentes dans le WAL (perte non détectée par integrity_check) et la
  // rotation par date de fichier n'est pas fiable (la copie conserve la date de la source).
  // La sauvegarde quotidienne est faite par le serveur Next, propriétaire de la connexion, via
  // l'API backup() de SQLite avec contrôle d'intégrité et de comptages (instrumentation.ts →
  // lib/backup.ts). Les anciennes sauvegardes Electron (backup_AAAA-MM-JJ.sqlite) sont conservées.
  const backupDir = path.join(userDataPath, 'backups');
  logToFile(
    'INFO',
    `[Backup] Sauvegarde journalière déléguée au serveur (API backup de SQLite, vérifiée) — ${isDev ? 'dossier backups de la base de développement' : backupDir}.`
  );
}

module.exports = {
  performDailyBackup,
};
