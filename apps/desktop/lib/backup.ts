import db from '@/lib/db';
import type BetterSqlite3 from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Service de Sauvegarde Vérifiée (Lot C — D5)
 * Utilise l'API native `db.backup()` de better-sqlite3 pour garantir
 * une copie cohérente même en mode WAL, suivie d'un `PRAGMA integrity_check`.
 */

export interface BackupMetadata {
  filename: string;
  filepath: string;
  sizeBytes: number;
  createdAt: string;
  label: string;
}

/** Tables dont la sauvegarde doit contenir au moins les lignes présentes avant son début. */
const VERIFIED_TABLES = ['invoices', 'invoice_items', 'payments', 'ledger_entries', 'credit_notes', 'audit_logs'];

function countRows(conn: BetterSqlite3.Database, table: string): number | null {
  try {
    return (conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  } catch {
    return null; // table absente : rien à comparer
  }
}

/**
 * Crée une sauvegarde cohérente et intègre de la base SQLite active (Mission 06, ADR-0089).
 * Exécutée dans le processus Next.js qui détient la connexion : l'API `backup()` copie aussi
 * les transactions encore présentes dans le WAL, y compris pendant des écritures.
 * Étapes : fichier partiel → integrity_check → comptages (la copie contient au moins ce que la
 * source contenait avant la sauvegarde) → renommage → rotation, uniquement après succès.
 */
export async function createVerifiedBackup(dir: string, label: string = 'manual', keepCount: number = 7): Promise<string> {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeLabel = label.replace(/[^a-zA-Z0-9_-]/g, '_');
  const dest = path.join(dir, `backup_${safeLabel}_${timestamp}.sqlite`);
  const partial = `${dest}.partial`;
  const before = Object.fromEntries(VERIFIED_TABLES.map((t) => [t, countRows(db, t)]));

  try {
    // 1. Sauvegarde en ligne cohérente (jamais de fs.copyFileSync en WAL)
    await db.backup(partial);

    // 2. Intégrité et comptages : integrity_check seul ne détecte pas des transactions manquantes
    const Database = (await import('better-sqlite3')).default;
    const check = new Database(partial);
    try {
      // Copie autonome : un seul fichier, aucun -wal/-shm laissé à côté de la sauvegarde
      check.pragma('journal_mode = DELETE');
      const result = check.pragma('integrity_check', { simple: true });
      if (result !== 'ok') {
        throw new Error(`Sauvegarde corrompue détectée (${String(result)})`);
      }
      for (const table of VERIFIED_TABLES) {
        const expected = before[table];
        if (expected === null) continue;
        const got = countRows(check, table);
        if (got === null || got < expected) {
          throw new Error(`Sauvegarde incomplète : ${table} = ${got ?? 'absente'} ligne(s), au moins ${expected} attendue(s)`);
        }
      }
    } finally {
      check.close();
    }

    // 3. Publication atomique du fichier vérifié
    fs.renameSync(partial, dest);
  } catch (err) {
    try {
      for (const leftover of [partial, `${partial}-wal`, `${partial}-shm`, `${partial}-journal`]) {
        if (fs.existsSync(leftover)) fs.unlinkSync(leftover); // uniquement les fichiers de CETTE sauvegarde
      }
    } catch {
      // Silencieux
    }
    throw err;
  }

  // 4. Rotation, seulement après le succès de la nouvelle sauvegarde
  pruneBackups(dir, keepCount);
  return dest;
}

/** Clé chronologique tirée du NOM (backup_<label>_<horodatage>.sqlite), jamais de la date du fichier. */
function backupNameKey(name: string): string | null {
  if (!name.startsWith('backup_') || !name.endsWith('.sqlite')) return null;
  const iso = /(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z)/.exec(name);
  if (iso) return iso[1];
  const parts = name.slice(0, -'.sqlite'.length).split('_');
  return parts.length >= 3 ? parts.slice(2).join('_') : null;
}

/**
 * Nettoie les anciennes sauvegardes gérées (backup_<label>_<horodatage>.sqlite) pour ne conserver
 * que les N plus récentes, d'après la date contenue dans le NOM : une copie de fichier conserve la
 * date de la source, la date du fichier n'est donc pas fiable. Les autres fichiers (anciennes
 * sauvegardes Electron backup_AAAA-MM-JJ.sqlite, sauvegardes pré-migration) ne sont jamais supprimés.
 */
export function pruneBackups(dir: string, keepCount: number = 7): void {
  try {
    if (!fs.existsSync(dir)) return;
    const managed = fs
      .readdirSync(dir)
      .map((name) => ({ name, key: backupNameKey(name) }))
      .filter((f): f is { name: string; key: string } => f.key !== null)
      .sort((a, b) => (a.key === b.key ? b.name.localeCompare(a.name) : b.key.localeCompare(a.key)));

    for (const item of managed.slice(keepCount)) {
      try {
        fs.unlinkSync(path.join(dir, item.name));
      } catch {
        // Fichier verrouillé : nouvelle tentative au prochain passage
      }
    }
  } catch {
    // Non bloquant
  }
}

/** Dossier des sauvegardes : userData/backups en production, sinon à côté de la base réellement utilisée. */
export function resolveBackupDir(): string {
  const userData = process.env.ELECTRON_USERDATA_PATH;
  if (userData && userData.trim() !== '') return path.join(userData, 'backups');
  const dbFile = String((db as unknown as { name?: string }).name || '');
  return path.join(dbFile && dbFile !== ':memory:' ? path.dirname(dbFile) : process.cwd(), 'backups');
}

/** Sauvegarde quotidienne (une par jour UTC), déclenchée au démarrage du serveur (instrumentation.ts). */
export async function runDailyBackupIfNeeded(
  opts: { dir?: string; keep?: number } = {}
): Promise<{ status: 'created' | 'skipped' | 'failed'; path?: string; error?: string }> {
  const dir = opts.dir ?? resolveBackupDir();
  const today = new Date().toISOString().slice(0, 10);
  try {
    if (fs.existsSync(dir) && fs.readdirSync(dir).some((f) => f.startsWith(`backup_daily_${today}`) && f.endsWith('.sqlite'))) {
      return { status: 'skipped' };
    }
    const created = await createVerifiedBackup(dir, 'daily', opts.keep ?? 7);
    return { status: 'created', path: created };
  } catch (e) {
    return { status: 'failed', error: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * Liste les sauvegardes disponibles dans le répertoire donné.
 */
export function listBackups(dir: string): BackupMetadata[] {
  if (!fs.existsSync(dir)) return [];
  const files = fs.readdirSync(dir);
  return files
    .filter((f) => f.startsWith('backup_') && f.endsWith('.sqlite'))
    .map((f) => {
      const full = path.join(dir, f);
      const stat = fs.statSync(full);
      const base = f.replace('.sqlite', '');
      const parts = base.split('_');
      const label = parts.length >= 2 ? parts[1] : 'unknown';
      const isoSuffix = parts.length >= 3 ? parts.slice(2).join('_') : '';
      return {
        filename: f,
        filepath: full,
        sizeBytes: stat.size,
        createdAt: stat.mtime.toISOString(),
        label,
        _isoSuffix: isoSuffix,
      };
    })
    .sort((a, b) => {
      const diff = new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      if (diff !== 0) return diff;
      return b._isoSuffix.localeCompare(a._isoSuffix);
    })
    .map(({ _isoSuffix: _ignored, ...rest }) => rest);
}
