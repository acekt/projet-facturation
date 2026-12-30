import Database from 'better-sqlite3';
import fs from 'fs';

/**
 * Restauration d'une sauvegarde, étape « démarrage » (ADR-0105, lot D).
 *
 * L'écran Paramètres > Protection des données ne remplace jamais la base ouverte : il prépare une copie vérifiée de la
 * sauvegarde choisie (`<base>.restore-staged`), fait une sauvegarde de sécurité de l'état courant, puis écrit
 * le marqueur `<base>.restore-pending.json` et redémarre. Au démarrage suivant, AVANT l'ouverture de la base,
 * `applyPendingRestore` contrôle à nouveau la copie, met l'ancienne base de côté (`<base>.before-restore-<date>`)
 * et installe la copie. Le résultat est écrit dans `<base>.restore-result.json` pour l'écran.
 * Ce module n'importe pas `@/lib/db` : il s'exécute avant elle.
 */

export interface RestorePendingMarker {
  source: string;
  staged: string;
  safetyBackup: string;
  requestedAt: string;
  requestedBy: string;
  requestedByName?: string | null;
  tenantId?: string | null;
}

export interface RestoreResult {
  status: 'success' | 'failed';
  at: string;
  source: string;
  safetyBackup: string;
  previousDatabase?: string;
  error?: string;
  requestedBy: string;
  requestedByName?: string | null;
  tenantId?: string | null;
}

export const restorePaths = (dbPath: string) => ({
  marker: `${dbPath}.restore-pending.json`,
  staged: `${dbPath}.restore-staged`,
  result: `${dbPath}.restore-result.json`,
});

/** Contrôle d'intégrité d'un fichier SQLite ouvert en lecture seule. Retourne null si sain, sinon le motif. */
export function integrityProblem(file: string): string | null {
  if (!fs.existsSync(file)) return 'fichier introuvable';
  let conn: Database.Database | null = null;
  try {
    conn = new Database(file, { readonly: true, fileMustExist: true });
    const result = conn.pragma('integrity_check', { simple: true });
    return result === 'ok' ? null : `contrôle d'intégrité : ${String(result)}`;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  } finally {
    try {
      conn?.close();
    } catch {
      // déjà fermée
    }
  }
}

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');

function moveIfExists(from: string, to: string) {
  if (fs.existsSync(from)) fs.renameSync(from, to);
}

/**
 * Applique la restauration en attente, s'il y en a une. Ne lève jamais d'exception : en cas d'échec, la base
 * courante reste en place (ou est remise en place) et l'échec est consigné pour l'écran.
 */
export function applyPendingRestore(dbPath: string, log: (msg: string) => void = () => {}): RestoreResult | null {
  const p = restorePaths(dbPath);
  if (!fs.existsSync(p.marker)) return null;

  let marker: RestorePendingMarker;
  try {
    marker = JSON.parse(fs.readFileSync(p.marker, 'utf8')) as RestorePendingMarker;
  } catch (e) {
    log(`[restore] Marqueur illisible, restauration abandonnée : ${e instanceof Error ? e.message : String(e)}`);
    try { fs.unlinkSync(p.marker); } catch { /* ignore */ }
    return null;
  }

  const base: Omit<RestoreResult, 'status'> = {
    at: new Date().toISOString(),
    source: marker.source,
    safetyBackup: marker.safetyBackup,
    requestedBy: marker.requestedBy,
    requestedByName: marker.requestedByName ?? null,
    tenantId: marker.tenantId ?? null,
  };
  const finish = (result: RestoreResult) => {
    try { fs.writeFileSync(p.result, JSON.stringify(result, null, 2)); } catch { /* écran sans compte rendu */ }
    try { fs.unlinkSync(p.marker); } catch { /* ignore */ }
    if (result.status === 'failed') {
      try { if (fs.existsSync(p.staged)) fs.unlinkSync(p.staged); } catch { /* ignore */ }
    }
    log(`[restore] ${result.status === 'success' ? 'Restauration appliquée' : `Restauration refusée : ${result.error}`}`);
    return result;
  };

  // La copie doit être celle préparée par l'écran, et toujours saine.
  if (marker.staged !== p.staged) {
    return finish({ ...base, status: 'failed', error: 'copie préparée inattendue' });
  }
  const problem = integrityProblem(p.staged);
  if (problem) {
    return finish({ ...base, status: 'failed', error: `copie de la sauvegarde invalide (${problem})` });
  }
  if (!marker.safetyBackup || !fs.existsSync(marker.safetyBackup)) {
    return finish({ ...base, status: 'failed', error: "sauvegarde de sécurité de l'état courant introuvable" });
  }

  const previous = `${dbPath}.before-restore-${stamp()}`;
  const moved: Array<[string, string]> = [];
  try {
    // 1. L'ancienne base et ses journaux sont mis de côté (jamais supprimés).
    for (const suffix of ['', '-wal', '-shm']) {
      if (fs.existsSync(dbPath + suffix)) {
        moveIfExists(dbPath + suffix, previous + suffix);
        moved.push([previous + suffix, dbPath + suffix]);
      }
    }
    // 2. La copie vérifiée devient la base.
    fs.renameSync(p.staged, dbPath);
    return finish({ ...base, status: 'success', previousDatabase: fs.existsSync(previous) ? previous : undefined });
  } catch (e) {
    // Remise en place de l'ancienne base si l'échange a échoué en cours de route.
    for (const [from, to] of moved.reverse()) {
      try { if (!fs.existsSync(to)) fs.renameSync(from, to); } catch { /* signalé ci-dessous */ }
    }
    return finish({ ...base, status: 'failed', error: `échange des fichiers impossible : ${e instanceof Error ? e.message : String(e)}` });
  }
}
