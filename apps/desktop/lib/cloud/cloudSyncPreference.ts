import fs from 'fs';
import path from 'path';
import db from '@/lib/db';

/**
 * Réglage « Synchronisation Cloud » de CE poste (décision de l'utilisateur, 2026-11-23).
 *
 * - Désactivé par défaut : tant qu'il est désactivé, l'application ne contacte jamais Supabase
 *   (ni connexion en arrière-plan, ni repli Cloud, ni synchronisation, ni création de compte Cloud).
 * - Rangé par poste, dans `cloud-sync.json` à côté de la base locale. Il n'est volontairement PAS dans la
 *   table `settings`, qui est synchronisée : activer le Cloud sur un poste ne doit pas l'activer ailleurs.
 */
const FILE_NAME = 'cloud-sync.json';

/** Valeur en mémoire pour une base sans fichier (tests en mémoire). */
let memoryValue: boolean | null = null;

function preferenceFile(): string | null {
  const dbFile = (db as unknown as { name?: string }).name;
  if (!dbFile || dbFile === ':memory:' || dbFile.startsWith('file::memory:')) return null;
  return path.join(path.dirname(dbFile), FILE_NAME);
}

export function isCloudSyncEnabled(): boolean {
  const file = preferenceFile();
  if (!file) return memoryValue === true;
  try {
    if (!fs.existsSync(file)) return false;
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as { enabled?: unknown };
    return parsed.enabled === true;
  } catch {
    // Fichier illisible : on reste sur la valeur sûre (aucun contact avec le Cloud).
    return false;
  }
}

export function setCloudSyncEnabled(enabled: boolean, changedBy?: string | null): void {
  const file = preferenceFile();
  if (!file) {
    memoryValue = enabled;
    return;
  }
  const payload = JSON.stringify(
    { enabled, updatedAt: new Date().toISOString(), updatedBy: changedBy ?? null },
    null,
    2
  );
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, payload, 'utf8');
  fs.renameSync(tmp, file);
}

/** Réservé aux tests. */
export function resetCloudSyncPreferenceForTests(): void {
  memoryValue = null;
}
