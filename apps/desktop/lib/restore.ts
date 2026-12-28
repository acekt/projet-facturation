import db from '@/lib/db';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { createVerifiedBackup, listBackups, resolveBackupDir, type BackupMetadata } from '@/lib/backup';
import { ALL_MIGRATIONS } from '@/lib/db/migrations';
import { integrityProblem, restorePaths, type RestorePendingMarker, type RestoreResult } from '@/lib/db/restore-apply';

/**
 * Restauration d'une sauvegarde, étape « écran » (ADR-0105, lot D) : contrôle, copie préparée, sauvegarde de
 * sécurité et marqueur. L'échange des fichiers a lieu au redémarrage (lib/db/restore-apply.ts).
 */

export interface BackupInspection {
  filename: string;
  createdAt: string;
  sizeBytes: number;
  label: string;
  integrityOk: boolean;
  schemaVersion: number | null;
  appSchemaVersion: number;
  counts: { invoices: number | null; quotes: number | null; clients: number | null; payments: number | null };
  lastDocumentDate: string | null;
  tenantIds: string[];
  /** Motifs qui interdisent la restauration (vide = restaurable). */
  problems: string[];
  /** Points d'attention sans blocage. */
  warnings: string[];
}

export interface RestoreStatus {
  pending: { source: string; requestedAt: string } | null;
  lastResult: (RestoreResult & { sourceName: string; audited?: boolean }) | null;
}

const APP_SCHEMA_VERSION = Math.max(...ALL_MIGRATIONS.map((m) => m.version));
const dbFile = () => String((db as unknown as { name?: string }).name || '');

function count(conn: Database.Database, table: string): number | null {
  try {
    return (conn.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE deletedAt IS NULL`).get() as { n: number }).n;
  } catch {
    try {
      return (conn.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
    } catch {
      return null;
    }
  }
}

/** Administrateurs actifs de la sauvegarde ; null si la table ne permet pas de le savoir. */
function activeAdminsOf(conn: Database.Database): number | null {
  try {
    return (conn.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND is_active = 1 AND deletedAt IS NULL").get() as { n: number }).n;
  } catch {
    return null;
  }
}

function tenantIdsOf(conn: Database.Database): string[] {
  try {
    return (conn.prepare("SELECT DISTINCT tenant_id AS t FROM users WHERE tenant_id IS NOT NULL AND tenant_id != ''").all() as { t: string }[]).map((r) => r.t);
  } catch {
    return [];
  }
}

/** Sauvegardes gérées par l'application, les plus récentes d'abord. */
export function listRestorableBackups(): BackupMetadata[] {
  return listBackups(resolveBackupDir());
}

/** Résout un nom de sauvegarde en chemin, UNIQUEMENT parmi les fichiers du dossier des sauvegardes. */
function resolveBackupFile(filename: string): BackupMetadata | null {
  if (typeof filename !== 'string' || filename !== path.basename(filename)) return null;
  return listRestorableBackups().find((b) => b.filename === filename) ?? null;
}

export function inspectBackup(filename: string, currentTenantId: string | null): BackupInspection | null {
  const meta = resolveBackupFile(filename);
  if (!meta) return null;

  const problems: string[] = [];
  const warnings: string[] = [];
  const integrity = integrityProblem(meta.filepath);
  if (integrity) problems.push(`Sauvegarde endommagée (${integrity}).`);

  let schemaVersion: number | null = null;
  let counts: BackupInspection['counts'] = { invoices: null, quotes: null, clients: null, payments: null };
  let lastDocumentDate: string | null = null;
  let tenantIds: string[] = [];
  let activeAdmins: number | null = null;
  if (!integrity) {
    const conn = new Database(meta.filepath, { readonly: true, fileMustExist: true });
    try {
      schemaVersion = Number(conn.pragma('user_version', { simple: true }) || 0);
      counts = { invoices: count(conn, 'invoices'), quotes: count(conn, 'quotes'), clients: count(conn, 'clients'), payments: count(conn, 'payments') };
      try {
        lastDocumentDate =
          (conn.prepare('SELECT MAX(d) AS d FROM (SELECT MAX(created_at) AS d FROM invoices UNION ALL SELECT MAX(created_at) FROM quotes)').get() as { d: string | null })
            ?.d ?? null;
      } catch {
        lastDocumentDate = null;
      }
      tenantIds = tenantIdsOf(conn);
      activeAdmins = activeAdminsOf(conn);
    } finally {
      conn.close();
    }
    if (schemaVersion > APP_SCHEMA_VERSION) {
      problems.push(`Sauvegarde créée par une version plus récente de Facturier (schéma ${schemaVersion}, cette version gère ${APP_SCHEMA_VERSION}).`);
    } else if (schemaVersion < APP_SCHEMA_VERSION) {
      warnings.push(`Sauvegarde d'une version antérieure (schéma ${schemaVersion}) : elle sera mise à niveau au redémarrage.`);
    }
    if (counts.invoices === null || counts.clients === null) {
      problems.push("Ce fichier ne contient pas les tables de Facturier.");
    }
    if (activeAdmins === 0) {
      problems.push("Sauvegarde sans administrateur actif (faite avant la configuration du poste) : personne ne pourrait s'y connecter.");
    }
    if (currentTenantId && tenantIds.length > 0 && !tenantIds.includes(currentTenantId)) {
      problems.push('Sauvegarde d\'une autre organisation : restauration refusée.');
    }
    if (currentTenantId && tenantIds.length === 0) {
      warnings.push("Sauvegarde antérieure au rattachement Cloud de ce poste : il faudra le rattacher de nouveau.");
    }
  }

  return {
    filename: meta.filename,
    createdAt: meta.createdAt,
    sizeBytes: meta.sizeBytes,
    label: meta.label,
    integrityOk: !integrity,
    schemaVersion,
    appSchemaVersion: APP_SCHEMA_VERSION,
    counts,
    lastDocumentDate,
    tenantIds,
    problems,
    warnings,
  };
}

/**
 * Prépare la restauration : contrôle, copie dans `<base>.restore-staged` (la rotation des sauvegardes ne peut
 * plus la supprimer), sauvegarde de sécurité vérifiée de l'état courant, marqueur. Rien n'est remplacé ici.
 */
export async function scheduleRestore(
  filename: string,
  actor: { userId: string; name?: string | null; tenantId: string | null },
): Promise<{ ok: true; safetyBackup: string } | { ok: false; error: string }> {
  const target = dbFile();
  if (!target || target === ':memory:') return { ok: false, error: 'Base de données courante introuvable.' };
  const p = restorePaths(target);
  if (fs.existsSync(p.marker)) return { ok: false, error: 'Une restauration est déjà en attente du redémarrage.' };

  const inspection = inspectBackup(filename, actor.tenantId);
  if (!inspection) return { ok: false, error: 'Sauvegarde introuvable dans le dossier des sauvegardes.' };
  if (inspection.problems.length > 0) return { ok: false, error: inspection.problems.join(' ') };
  const meta = resolveBackupFile(filename) as BackupMetadata;

  try {
    fs.copyFileSync(meta.filepath, p.staged);
    const stagedProblem = integrityProblem(p.staged);
    if (stagedProblem) throw new Error(`copie invalide (${stagedProblem})`);

    // Sauvegarde de sécurité : la rotation garde toutes les sauvegardes existantes (+ celle-ci).
    const dir = resolveBackupDir();
    const keep = Math.max(7, listBackups(dir).length + 1);
    const safetyBackup = await createVerifiedBackup(dir, 'avant-restauration', keep);

    const marker: RestorePendingMarker = {
      source: meta.filepath,
      staged: p.staged,
      safetyBackup,
      requestedAt: new Date().toISOString(),
      requestedBy: actor.userId,
      requestedByName: actor.name ?? null,
      tenantId: actor.tenantId,
    };
    fs.writeFileSync(p.marker, JSON.stringify(marker, null, 2));
    return { ok: true, safetyBackup };
  } catch (e) {
    try { if (fs.existsSync(p.staged)) fs.unlinkSync(p.staged); } catch { /* ignore */ }
    return { ok: false, error: `Préparation de la restauration impossible : ${e instanceof Error ? e.message : String(e)}` };
  }
}

/** Annule une restauration en attente (avant redémarrage). */
export function cancelPendingRestore(): boolean {
  const target = dbFile();
  if (!target) return false;
  const p = restorePaths(target);
  if (!fs.existsSync(p.marker)) return false;
  fs.unlinkSync(p.marker);
  try { if (fs.existsSync(p.staged)) fs.unlinkSync(p.staged); } catch { /* ignore */ }
  return true;
}

export function readRestoreStatus(): RestoreStatus {
  const target = dbFile();
  if (!target) return { pending: null, lastResult: null };
  const p = restorePaths(target);
  let pending: RestoreStatus['pending'] = null;
  let lastResult: RestoreStatus['lastResult'] = null;
  try {
    if (fs.existsSync(p.marker)) {
      const m = JSON.parse(fs.readFileSync(p.marker, 'utf8')) as RestorePendingMarker;
      pending = { source: path.basename(m.source), requestedAt: m.requestedAt };
    }
  } catch {
    pending = null;
  }
  try {
    if (fs.existsSync(p.result)) {
      const r = JSON.parse(fs.readFileSync(p.result, 'utf8')) as RestoreResult;
      lastResult = { ...r, sourceName: path.basename(r.source) };
    }
  } catch {
    lastResult = null;
  }
  return { pending, lastResult };
}

/** Compte rendu lu par l'administrateur : le fichier est retiré. */
export function dismissRestoreResult(): void {
  const target = dbFile();
  if (!target) return;
  const p = restorePaths(target);
  try { if (fs.existsSync(p.result)) fs.unlinkSync(p.result); } catch { /* ignore */ }
}

/** Marque le compte rendu comme inscrit au journal (une seule écriture d'audit par restauration). */
export function markRestoreResultAudited(): void {
  const target = dbFile();
  if (!target) return;
  const p = restorePaths(target);
  try {
    const data = JSON.parse(fs.readFileSync(p.result, 'utf8'));
    fs.writeFileSync(p.result, JSON.stringify({ ...data, audited: true }, null, 2));
  } catch {
    // compte rendu absent : rien à marquer
  }
}
