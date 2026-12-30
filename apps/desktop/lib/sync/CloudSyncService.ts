import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import db from '@/lib/db';
import { reconcileLocalTenantId } from '@/lib/api/tenant';
import { normalizeCloudRole, isPlatformAdminRoleName, UNRECOGNIZED_CLOUD_ROLE_ERROR } from '@/lib/auth/cloudRole';
import { SYNC_TABLES, type SyncTableConfig } from './localSchema';
import { processPendingMembers } from './cloudMembers';
import { sendSyncTelemetry } from './TelemetryReporter';
import { retainHubCache, saveHubCache } from '@/lib/api/hub-cache';
import { getErrorMessage } from '@/lib/utils/action-error';
import { ensureSyncConflictsTable } from '@/lib/db/migrations/0012_sync_conflicts';

/**
 * CloudSyncService — pont SQLite local (better-sqlite3) <-> Supabase.
 * ---------------------------------------------------------------------------
 *  - Local-first : SQLite reste la source de vérité de l'UI.
 *  - Push : lignes modifiées (updated_at > synced_at) + suppressions (tombstones).
 *  - Pull : lignes dont server_updated_at > curseur (par table et par tenant).
 *  - Conflits : Last-Write-Wins sur updated_at (ISO UTC). Les collisions de numérotation
 *    documentaire (23505 sur quotes/invoices/credit_notes) sont ENREGISTRÉES dans sync_conflicts,
 *    jamais résolues par suppression ni renumérotation (ADR-0089, mission 06).
 *  - Aucune suppression physique distante d'un document comptable (ADR-0035).
 *  - Multi-tenant : tout est filtré par tenant_id (et protégé par RLS côté Supabase).
 * Exécuté uniquement côté serveur Next (Server Action) avec le JWT de l'utilisateur.
 */

const BATCH = 200;
const PULL_PAGE = 1000;
/**
 * Quarantaine d'envoi (P3, ADR-0098) : une ligne refusée QUARANTINE_ATTEMPTS fois n'est plus envoyée, sauf si elle
 * a été modifiée depuis son dernier échec, ou si ce dernier échec date de plus de QUARANTINE_RETRY_HOURS (le refus
 * peut dépendre de la session qui envoie, ou d'une panne passagère). Jamais de perte : la ligne reste à envoyer.
 */
export const QUARANTINE_ATTEMPTS = 5;
export const QUARANTINE_RETRY_HOURS = 24;

/**
 * Condition SQL « échec `f` encore en quarantaine » pour une ligne de la table `table` (règle unique, lue par
 * l'envoi et par l'écran de synchronisation) : au moins QUARANTINE_ATTEMPTS échecs, ligne inchangée depuis le
 * dernier échec, dernier échec de moins de QUARANTINE_RETRY_HOURS.
 */
export function quarantineActiveSql(table: string, failureAlias = 'f'): string {
  return `${failureAlias}.attempts >= ${QUARANTINE_ATTEMPTS}
    AND julianday(${failureAlias}.last_attempt_at) >= julianday(${table}.updated_at)
    AND julianday(${failureAlias}.last_attempt_at) > julianday('now') - ${QUARANTINE_RETRY_HOURS} / 24.0`;
}
const NUMBERED_TABLES = new Set(['quotes', 'invoices', 'credit_notes']);
export const SYNC_COOLDOWN_MS = 60_000;

export interface SyncReport {
  status?: 'completed' | 'skipped';
  reason?: 'already_running' | 'cooldown' | 'disabled';
  tenantId: string;
  pushed: number;
  pulled: number;
  deleted: number;
  skipped: number;
  errors: string[];
  /** Conflits de synchronisation non arbitrés à la fin du cycle (ADR-0089). */
  conflicts?: number;
}

const toSnake = (s: string) => s.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());

/**
 * Secrets qui restent EXCLUSIVEMENT sur le poste (R1, complément de l'ADR-0098, SEC-06).
 * Ils ne sont jamais envoyés à Supabase (push) et jamais remplacés par une valeur venue du Cloud (pull),
 * même si une colonne du même nom est ajoutée un jour à la table distante. Noms locaux et noms distants.
 */
export const LOCAL_SECRET_COLUMNS: Readonly<Record<string, ReadonlySet<string>>> = {
  settings: new Set(['smtpPass', 'smtp_pass', 'geminiApiKey', 'gemini_api_key']),
};
const isLocalSecretColumn = (table: string, column: string) => LOCAL_SECRET_COLUMNS[table]?.has(column) === true;

/**
 * Choix apparus après la version 1.1.0 : modèle et couleur de la feuille A4 (ADR-0110). Une valeur vide veut dire « jamais
 * choisi » : elle n'est pas envoyée, et n'efface rien quand elle arrive. Un Cloud qui n'a pas encore ces colonnes refuserait
 * toute la ligne : elle part alors sans elles, et le choix est renvoyé dès que le Cloud les connaît.
 */
const LATE_CHOICES: Readonly<Record<string, readonly string[]>> = { settings: ['documentModel', 'documentColor'] };
const LATE_CHOICES_WAITING = 'late_choices_waiting';

/** Normalise un horodatage SQLite ('YYYY-MM-DD HH:MM:SS') ou ISO en ISO UTC. */
function toIso(v: unknown): string | null {
  if (!v) return null;
  let s = String(v);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function env() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) throw new Error('Configuration Supabase manquante (NEXT_PUBLIC_SUPABASE_URL / ANON_KEY).');
  return { url, anon };
}

function clientWithToken(accessToken: string): SupabaseClient {
  const { url, anon } = env();
  return createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error(`${label}: délai dépassé`)), ms)),
  ]);
}

function localColumns(table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map((c) => c.name);
}

function getMeta(key: string): string | null {
  const row = db.prepare('SELECT value FROM sync_meta WHERE key = ?').get(key) as { value: string } | undefined;
  return row?.value ?? null;
}
function setMeta(key: string, value: string) {
  db.prepare('INSERT INTO sync_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

/**
 * Audit 24/12 (D9, D13) : les synchronisations automatiques sont silencieuses ; une erreur (session Cloud absente,
 * organisation suspendue, licence expirée…) n'était visible nulle part et Paramètres > Protection des données affichait
 * « Aucun problème ». La dernière issue est conservée ici et affichée dans la carte « Synchronisation Cloud ».
 */
export function recordSyncOutcome(error: string | null): void {
  try {
    if (error) {
      setMeta('last_sync_error', error.slice(0, 500));
      setMeta('last_sync_error_at', new Date().toISOString());
    } else {
      db.prepare("DELETE FROM sync_meta WHERE key IN ('last_sync_error', 'last_sync_error_at')").run();
    }
  } catch {
    // sync_meta absente (base non migrée) : rien à enregistrer
  }
}

export interface CloudSyncStatus {
  lastSyncAt: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
}

export function getCloudSyncStatus(): CloudSyncStatus {
  try {
    return {
      lastSyncAt: getMeta('last_sync_at'),
      lastError: getMeta('last_sync_error'),
      lastErrorAt: getMeta('last_sync_error_at'),
    };
  } catch {
    return { lastSyncAt: null, lastError: null, lastErrorAt: null };
  }
}

export interface CompositeCursor {
  ts: string;
  id: string;
}

export function parseCursor(raw: string | null): CompositeCursor | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && typeof parsed.ts === 'string') {
      return { ts: parsed.ts, id: String(parsed.id || '') };
    }
  } catch {
    // Format legacy (string ISO simple)
  }
  return { ts: raw, id: '' };
}

function recordSyncFailure(table: string, recordId: string, error: string) {
  try {
    db.prepare(`
      INSERT INTO sync_failures (table_name, record_id, error, attempts, last_attempt_at)
      VALUES (?, ?, ?, 1, strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      ON CONFLICT(table_name, record_id) DO UPDATE SET
        attempts = sync_failures.attempts + 1,
        error = excluded.error,
        last_attempt_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
    `).run(table, recordId, String(error).slice(0, 500));
  } catch {
    // sync_failures table may not exist yet in test harness without ensureSyncSchema
  }
}

function clearSyncFailure(table: string, recordId: string) {
  try {
    db.prepare('DELETE FROM sync_failures WHERE table_name = ? AND record_id = ?').run(table, recordId);
  } catch {
    // Non bloquant
  }
}

// ---------------------------------------------------------------------------
// INTÉGRITÉ (Mission 06, ADR-0089) : conflits non destructifs, délais maximaux
// ---------------------------------------------------------------------------

/** Documents comptables : jamais supprimés physiquement par la synchronisation (ADR-0035). */
const ACCOUNTING_TABLES = new Set(['invoices', 'invoice_items', 'payments', 'credit_notes', 'credit_note_items', 'quotes', 'quote_items', 'audit_logs']);

/** Lignes enfants retenues (ou réimportées) avec leur document parent. */
const CHILD_PARENT: Record<string, { fk: string; parent: string; remoteFk: string }> = {
  invoice_items: { fk: 'invoiceId', parent: 'invoices', remoteFk: 'invoice_id' },
  payments: { fk: 'invoiceId', parent: 'invoices', remoteFk: 'invoice_id' },
  quote_items: { fk: 'quoteId', parent: 'quotes', remoteFk: 'quote_id' },
  credit_note_items: { fk: 'creditNoteId', parent: 'credit_notes', remoteFk: 'credit_note_id' },
};

/** 30 s par requête réseau, 5 min par synchronisation (décision D5 du préflight 06). */
const DEFAULT_TIMEOUTS = { requestMs: 30_000, totalMs: 300_000 };
let timeouts = { ...DEFAULT_TIMEOUTS };
let syncDeadline = 0;

/** Permet aux tests de raccourcir les délais (null = valeurs par défaut). */
export function setSyncTimeoutsForTests(t: { requestMs: number; totalMs: number } | null): void {
  timeouts = t ? { ...t } : { ...DEFAULT_TIMEOUTS };
}

/** Signal d'annulation d'une requête ; aucune nouvelle requête après l'échéance globale. */
function requestSignal(label: string): AbortSignal {
  if (syncDeadline > 0 && Date.now() > syncDeadline) {
    throw new Error(`${label} : délai global de synchronisation dépassé (${Math.round(timeouts.totalMs / 1000)} s), reprise au prochain cycle`);
  }
  return AbortSignal.timeout(timeouts.requestMs);
}

function assertNotTimedOut(signal: AbortSignal, label: string): void {
  if (signal.aborted) {
    throw new Error(`${label} : délai de ${timeouts.requestMs} ms dépassé, reprise au prochain cycle`);
  }
}

type ConflictKind = 'push_number_collision' | 'pull_number_collision' | 'tombstone_blocked';

function recordConflict(c: {
  table: string;
  recordId: string;
  kind: ConflictKind;
  otherId?: string | null;
  number?: string | null;
  tenantId?: string | null;
  detail: string;
}): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO sync_conflicts (table_name, record_id, kind, other_id, number, tenant_id, detail, first_seen_at, last_seen_at, occurrences, resolved_at, replayed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, NULL, NULL)
    ON CONFLICT(table_name, record_id, kind) DO UPDATE SET
      other_id = COALESCE(excluded.other_id, sync_conflicts.other_id),
      number = COALESCE(excluded.number, sync_conflicts.number),
      detail = excluded.detail,
      last_seen_at = excluded.last_seen_at,
      occurrences = sync_conflicts.occurrences + 1,
      resolved_at = NULL,
      replayed_at = NULL
  `).run(c.table, c.recordId, c.kind, c.otherId ?? null, c.number ?? null, c.tenantId ?? null, c.detail, now, now);
}

/** Marque un conflit comme arbitré : l'envoi reprend, ou le document distant sera réimporté. */
export function markSyncConflictResolved(table: string, recordId: string, kind: ConflictKind): void {
  ensureSyncConflictsTable(db);
  db.prepare('UPDATE sync_conflicts SET resolved_at = ? WHERE table_name = ? AND record_id = ? AND kind = ? AND resolved_at IS NULL')
    .run(new Date().toISOString(), table, recordId, kind);
}

/** Conflits non arbitrés (affichage, arbitrage). */
export function listOpenSyncConflicts(): Array<{ table_name: string; record_id: string; kind: string; other_id: string | null; number: string | null; detail: string | null; first_seen_at: string; occurrences: number }> {
  try {
    return db
      .prepare('SELECT table_name, record_id, kind, other_id, number, detail, first_seen_at, occurrences FROM sync_conflicts WHERE resolved_at IS NULL ORDER BY first_seen_at')
      .all() as Array<{ table_name: string; record_id: string; kind: string; other_id: string | null; number: string | null; detail: string | null; first_seen_at: string; occurrences: number }>;
  } catch {
    return [];
  }
}

function countOpenConflicts(): number {
  try {
    return (db.prepare('SELECT COUNT(*) n FROM sync_conflicts WHERE resolved_at IS NULL').get() as { n: number }).n;
  } catch {
    return 0;
  }
}

/** Mesure la dérive de l'horloge locale par rapport au serveur Supabase via l'en-tête HTTP Date */
async function measureClockDrift(): Promise<number | null> {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url) return null;
    const res = await fetch(`${url}/rest/v1/`, {
      method: 'HEAD',
      headers: { apikey: anon || '' },
    });
    const serverDate = res.headers.get('date');
    if (serverDate) {
      const serverTime = new Date(serverDate).getTime();
      const localTime = Date.now();
      const offsetMs = localTime - serverTime;
      setMeta('clock_offset_ms', String(offsetMs));
      return offsetMs;
    }
  } catch {
    // Non bloquant si hors ligne
  }
  return null;
}

/** Diagnostic tenant strict (Lot E2 / D11) */
function checkTenantIsolation(): { nullCount: number; affectedTables: string[] } {
  let nullCount = 0;
  const affectedTables: string[] = [];
  try {
    for (const cfg of SYNC_TABLES) {
      if (cfg.singleton) continue;
      const count = (db.prepare(`SELECT COUNT(*) as c FROM ${cfg.local} WHERE tenant_id IS NULL OR tenant_id = ''`).get() as { c: number })?.c || 0;
      if (count > 0) {
        nullCount += count;
        affectedTables.push(cfg.local);
      }
    }
    if (nullCount === 0) {
      setMeta('tenant_strict', '1');
    }
  } catch {
    // Tolérance
  }
  return { nullCount, affectedTables };
}

// ---------------------------------------------------------------------------
// Contexte : utilisateur, profil, tenant (avec provisioning si nécessaire)
// ---------------------------------------------------------------------------
/**
 * Utilisateur et organisation de la session LOCALE qui demande la synchronisation (correction F2, lot L2,
 * ADR-0099). Fournis par l'action serveur à partir de `getSession` (utilisateur relu en base).
 */
export interface LocalSyncIdentity {
  userId: string;
  localTenantId: string | null;
}

async function resolveContext(sb: SupabaseClient, accessToken: string, local: LocalSyncIdentity) {
  const { data: userData, error: userErr } = await sb.auth.getUser(accessToken);
  if (userErr || !userData.user) throw new Error('Session Supabase invalide ou expirée.');
  const user = userData.user;

  // F2 : le jeton Cloud doit appartenir à l'utilisateur connecté sur le poste (même identifiant, ou même adresse
  // e-mail pour un compte local créé avant le Cloud). Le jeton d'un autre utilisateur est refusé.
  const localUser = db.prepare('SELECT email FROM users WHERE id = ?').get(local.userId) as { email?: string | null } | undefined;
  const sameId = user.id === local.userId;
  const sameEmail = Boolean(localUser?.email && user.email && localUser.email.toLowerCase().trim() === user.email.toLowerCase().trim());
  if (!sameId && !sameEmail) {
    throw new Error("Le jeton Cloud n'appartient pas à l'utilisateur connecté sur ce poste.");
  }

  const readProfile = async () => {
    const { data, error } = await sb
      .from('profiles')
      .select('id, tenant_id, role')
      .eq('id', user.id)
      .maybeSingle();
    if (error) throw new Error(`Lecture du profil impossible : ${error.message}`);
    return data as { id: string; tenant_id: string | null; role: string | null } | null;
  };

  let profile = await readProfile();
  if (isPlatformAdminRoleName(profile?.role)) {
    throw new Error('Le Superadmin ne peut pas synchroniser le Desktop (réservé au Web Hub).');
  }

  // F5 / F2 : l'organisation locale est celle de la session (utilisateur relu en base), jamais celle du
  // « premier administrateur ».
  const previousLocalTenantId = local.localTenantId;
  // Vrai seulement si le compte Cloud vient d'être rattaché à une organisation par ce poste (premier lancement).
  let provisionedNow = false;

  if (!profile?.tenant_id) {
    // Premier lancement : le setup local n'a pas encore pu créer le tenant dans le Cloud.
    const settings = db.prepare('SELECT companyName FROM settings WHERE id = 1').get() as { companyName?: string } | undefined;
    const localUser = db
      .prepare('SELECT name, phone FROM users WHERE LOWER(email) = ? ORDER BY created_at ASC LIMIT 1')
      .get((user.email || '').toLowerCase()) as { name?: string; phone?: string } | undefined;

    const { error } = await sb.rpc('provision_tenant', {
      p_company_name: settings?.companyName || 'Mon entreprise',
      p_full_name: localUser?.name || (user.email || '').split('@')[0],
      p_phone: localUser?.phone || null,
    });
    if (error) throw new Error(`Provisioning du tenant impossible : ${error.message}`);
    profile = await readProfile();
    provisionedNow = true;
  }

  if (!profile?.tenant_id) throw new Error('Aucun tenant associé à ce compte.');

  // Rôle normalisé par la règle unique D-M6-1 (lib/auth/cloudRole.ts), lu après un éventuel rattachement.
  // Rôle vide, NULL ou inconnu : aucune synchronisation (et jamais de traitement réservé à l'administrateur).
  const role = normalizeCloudRole(profile.role);
  if (!role) throw new Error(UNRECOGNIZED_CLOUD_ROLE_ERROR);

  const cloudTenantId = String(profile.tenant_id);

  // F2 : une organisation Cloud déjà existante et DIFFÉRENTE de l'organisation locale est refusée ; les données
  // locales ne sont jamais ré-étiquetées vers une autre organisation.
  if (!provisionedNow && previousLocalTenantId && previousLocalTenantId !== cloudTenantId) {
    throw new Error("L'organisation Cloud de ce compte ne correspond pas à l'organisation de ce poste : synchronisation refusée.");
  }

  // Porte de licence et contrôle de suspension administrative
  const { data: tenantData } = await sb
    .from('tenants')
    .select('id, name, status, license_expires_at, trial_ends_at, plans(name, max_users, max_devices)')
    .eq('id', cloudTenantId)
    .maybeSingle();

  if (tenantData) {
    try {
      const { updateCachedLicenseStatus, updateCachedPlanQuota } = await import('@/lib/api/license');
      updateCachedLicenseStatus(
        cloudTenantId,
        tenantData.status as any,
        // ADR-0106 : une organisation à l'essai n'a pas de date de licence ; sans la fin d'essai, l'essai ne se
        // terminait jamais sur le poste. Pour une organisation active, seule la date de licence compte.
        licenceDeadline(tenantData as { status?: string | null; license_expires_at?: string | null; trial_ends_at?: string | null })
      );
      // ADR-0105 : limites de la formule gardées sur le poste (refus d'un utilisateur de trop, même hors ligne).
      const plan = (Array.isArray((tenantData as any).plans) ? (tenantData as any).plans[0] : (tenantData as any).plans) as
        | { name?: string; max_users?: number; max_devices?: number }
        | null
        | undefined;
      updateCachedPlanQuota(cloudTenantId, plan ? { planName: plan.name, maxUsers: plan.max_users, maxDevices: plan.max_devices } : null);
    } catch {
      // ignore
    }
  }

  // Audit 24/12 (D14) : le canal Hub (annonces) est lu AVANT de refuser la synchronisation, sinon une entreprise
  // suspendue ou expirée ne recevait plus aucune annonce, justement quand le Hub doit la prévenir.
  if (tenantData?.status === 'suspended' || tenantData?.status === 'expired') {
    const hubReport: SyncReport = { status: 'completed', tenantId: cloudTenantId, pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] };
    await withTimeout(pullHubChannel(sb, cloudTenantId, hubReport), timeouts.requestMs, 'canal Hub').catch(() => {});
  }

  if (tenantData?.status === 'suspended') {
    throw new Error(
      "Synchronisation suspendue : l'accès cloud de votre entreprise a été suspendu par l'administrateur du Hub."
    );
  }

  if (tenantData?.status === 'expired') {
    throw new Error(
      "Synchronisation interrompue : votre abonnement Facturier est expiré. Veuillez contacter le support pour renouveler votre licence."
    );
  }

  await claimDeviceSeat(sb);

  // Ré-étiquetage de l'organisation locale vers l'organisation Cloud UNIQUEMENT au premier rattachement (organisation
  // Cloud créée à l'instant pour ce compte). Sinon, seules les lignes sans organisation sont complétées.
  reconcileLocalTenantId(cloudTenantId, provisionedNow ? previousLocalTenantId : null);

  return { userId: user.id, tenantId: cloudTenantId, role };
}

/**
 * Quota de postes (ADR-0105) : le poste réserve sa place AVANT de synchroniser. Au-delà du quota de la formule,
 * la synchronisation est refusée avec un message explicite (visible dans Paramètres > Protection des données). Un Cloud sans la
 * migration 20261228120000 (fonction absente) ne bloque rien : compatibilité ascendante.
 */
export async function claimDeviceSeat(sb: SupabaseClient): Promise<void> {
  const { getDeviceInfo } = await import('@/lib/device/deviceId');
  const device = getDeviceInfo();
  const { data, error } = await sb.rpc('claim_device_seat', {
    p_device_id: device.deviceId,
    p_device_name: device.deviceName,
    p_os: device.os,
    p_app_version: device.appVersion,
  });
  if (error) {
    const code = (error as { code?: string }).code;
    if (code === 'PGRST202' || code === '42883') return; // fonction absente du Cloud : pas encore déployée
    throw new Error(`Réservation du poste impossible : ${error.message}`);
  }
  const seat = (data || {}) as { allowed?: boolean; used?: number; max?: number | null; plan?: string | null };
  if (seat.allowed === false) {
    const plan = seat.plan ? ` de la formule « ${seat.plan} »` : '';
    throw new Error(
      `Quota de postes atteint (${seat.used ?? '?'}/${seat.max ?? '?'})${plan} : ce poste ne peut pas se synchroniser. ` +
        'Libérez un poste depuis le Hub ou demandez une formule supérieure.'
    );
  }
}

/**
 * Résout une collision de numéro de document (code Postgres 23505 sur (tenant_id, number))
 * lorsque deux postes Desktop hors-ligne ont généré le même numéro séquentiel.
 */
/**
 * Résout une collision de numéro de document (23505) ou isole une ligne en échec
 * sans bloquer le reste de la table ou de la file.
 */
async function pushRowFallback(
  sb: SupabaseClient,
  cfg: SyncTableConfig,
  rows: Array<Record<string, unknown>>,
  payloads: Array<Record<string, unknown>>,
  markSynced: { run: (...params: unknown[]) => unknown },
  report: SyncReport,
  tenantId: string
) {
  for (let idx = 0; idx < rows.length; idx++) {
    const row = rows[idx];
    const rowId = String(row.id ?? '1');
    const label = `push ${cfg.remote}#${rowId}`;
    const signal = requestSignal(label);
    const { error } = await sb.from(cfg.remote).upsert([payloads[idx]], { onConflict: cfg.remotePk }).abortSignal(signal);
    assertNotTimedOut(signal, label);

    if (!error) {
      if (cfg.singleton) markSynced.run(row.updated_at);
      else markSynced.run(row.id, row.updated_at);
      clearSyncFailure(cfg.local, rowId);
      report.pushed++;
      continue;
    }

    const isUniqueCollision =
      error.code === '23505' ||
      error.message?.toLowerCase().includes('duplicate key') ||
      error.message?.toLowerCase().includes('unique constraint');

    if (isUniqueCollision && NUMBERED_TABLES.has(cfg.local) && typeof row.number === 'string') {
      // ADR-0089 : ni renumérotation ni suppression. Le document reste intact ; son envoi
      // (et celui de ses lignes et paiements) est suspendu jusqu'à arbitrage.
      recordConflict({
        table: cfg.local,
        recordId: rowId,
        kind: 'push_number_collision',
        number: row.number,
        tenantId,
        detail: 'Numéro déjà utilisé dans le cloud par un autre document : envoi suspendu, document local inchangé.',
      });
      report.errors.push(`Conflit de numérotation ${cfg.remote}#${rowId} (${row.number}) : document conservé localement, arbitrage requis.`);
      continue;
    }

    recordSyncFailure(cfg.local, rowId, error.message);
    report.errors.push(`${label}: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// PUSH
// ---------------------------------------------------------------------------

async function pushTable(sb: SupabaseClient, cfg: SyncTableConfig, tenantId: string, report: SyncReport) {
  const cols = localColumns(cfg.local);
  const hasTenant = cols.includes('tenant_id');

  // Rattache les lignes orphelines (créées avant le setup cloud) au tenant courant.
  if (hasTenant) {
    db.prepare(`UPDATE ${cfg.local} SET tenant_id = ? WHERE tenant_id IS NULL OR tenant_id = ''`).run(tenantId);
  }

  // Colonnes SQLite locales absentes du schéma Supabase distant déployé
  const LOCAL_ONLY_COLUMNS: Record<string, Set<string>> = {
    // Audit 24/12 (D7) : la configuration SMTP est propre au poste et n'existe pas dans tenant_settings (Cloud).
    // L'envoyer faisait refuser TOUTE la ligne (« Could not find the 'smtp_host' column ») à chaque cycle.
    settings: new Set([
      'logo_path', 'logo_sha256', 'logoPath', 'logoSha256',
      'smtpHost', 'smtpPort', 'smtpUser', 'smtpSecure', 'smtpFromEmail',
      'smtp_host', 'smtp_port', 'smtp_user', 'smtp_secure', 'smtp_from_email',
    ]),
    clients: new Set(['nif', 'rccm']),
    // updatedAt (local) deviendrait « updated_at » et entrerait en collision avec la colonne de synchronisation ;
    // le justificatif (image base64) reste sur le poste.
    ledger_entries: new Set(['updatedAt', 'proofImage', 'proof_image', 'hasProofImage', 'has_proof_image']),
    quotes: new Set(['dueDate', 'due_date']),
    invoices: new Set(['validUntil', 'valid_until']),
    credit_note_items: new Set(['deletedAt', 'deleted_at', 'serviceId', 'service_id']),
    invoice_items: new Set(['deletedAt', 'deleted_at', 'serviceId', 'service_id']),
    quote_items: new Set(['deletedAt', 'deleted_at', 'serviceId', 'service_id']),
    services: new Set(['trackStock', 'stockQuantity', 'minStockAlert', 'stockItemName', 'unit', 'applyCss', 'applyTps', 'applyTva', 'proofImage', 'track_stock', 'stock_quantity', 'min_stock_alert', 'stock_item_name', 'apply_css', 'apply_tps', 'apply_tva', 'proof_image']),
  };

  const dataCols = cols.filter((c) => {
    if (c === 'synced_at') return false;
    if (cfg.singleton && c === 'id') return false;
    const excludes = LOCAL_ONLY_COLUMNS[cfg.local];
    if (excludes && excludes.has(c)) return false;
    if (isLocalSecretColumn(cfg.local, c)) return false; // R1 : un secret ne quitte jamais le poste
    return true;
  });
  const lateChoices = LATE_CHOICES[cfg.local] ?? [];
  const markSynced = db.prepare(`UPDATE ${cfg.local} SET synced_at = updated_at WHERE ${cfg.singleton ? 'id = 1' : 'id = ?'} AND updated_at = ?`);

  // Exclusions appliquées AVANT le LIMIT (ADR-0089) : lignes en quarantaine (≥ 5 échecs),
  // documents en conflit d'envoi et lignes enfants d'un document en conflit d'envoi.
  const idExpr = cfg.singleton ? "'1'" : 'CAST(id AS TEXT)';
  const where: string[] = [];
  const params: unknown[] = [];
  if (hasTenant) {
    where.push('tenant_id = ?');
    params.push(tenantId);
  }
  where.push('(synced_at IS NULL OR updated_at > synced_at)');
  // P3 : quarantaine levée si la ligne a été modifiée depuis son dernier échec, ou après QUARANTINE_RETRY_HOURS.
  const ownId = cfg.singleton ? "'1'" : `CAST(${cfg.local}.id AS TEXT)`;
  where.push(`NOT EXISTS (SELECT 1 FROM sync_failures f WHERE f.table_name = ? AND f.record_id = ${ownId}
    AND ${quarantineActiveSql(cfg.local)})`);
  params.push(cfg.local);
  where.push(`${idExpr} NOT IN (SELECT record_id FROM sync_conflicts WHERE table_name = ? AND kind = 'push_number_collision' AND resolved_at IS NULL)`);
  params.push(cfg.local);
  const child = CHILD_PARENT[cfg.local];
  if (child && cols.includes(child.fk)) {
    where.push(`(${child.fk} IS NULL OR ${child.fk} NOT IN (SELECT record_id FROM sync_conflicts WHERE table_name = ? AND kind = 'push_number_collision' AND resolved_at IS NULL))`);
    params.push(child.parent);
  }
  // P3 : curseur sur rowid. Une ligne refusée reste « à envoyer » mais n'est pas resélectionnée dans la même
  // synchronisation : une seule tentative par ligne et par exécution (avant, un lot complet refusé était repris
  // jusqu'à épuiser les QUARANTINE_ATTEMPTS tentatives en une seule synchronisation).
  where.push('rowid > ?');
  const selectBatch = db.prepare(`SELECT rowid AS __sync_rowid, * FROM ${cfg.local} WHERE ${where.join(' AND ')} ORDER BY rowid LIMIT ${BATCH}`);
  let afterRowid = Number.MIN_SAFE_INTEGER;

  for (let guard = 0; guard < 500; guard++) {
    const rows = selectBatch.all(...params, afterRowid) as Array<Record<string, unknown>>;
    if (rows.length === 0) break;
    afterRowid = Number(rows[rows.length - 1].__sync_rowid);

    const payload = rows.map((r) => {
      const o: Record<string, unknown> = {};
      for (const c of dataCols) {
        if (r[c] == null && lateChoices.includes(c)) continue;
        o[toSnake(c)] = c === 'updated_at' ? toIso(r[c]) : r[c] ?? null;
      }
      o.tenant_id = tenantId;
      return o;
    });

    const label = `push ${cfg.remote}`;
    const send = async () => {
      const signal = requestSignal(label);
      const { error } = await sb.from(cfg.remote).upsert(payload, { onConflict: cfg.remotePk }).abortSignal(signal);
      assertNotTimedOut(signal, label);
      return error;
    };
    let error = await send();
    if (error?.code === 'PGRST204' && lateChoices.length > 0) {
      for (const row of payload) for (const c of lateChoices) delete row[toSnake(c)];
      error = await send();
      if (!error) setMeta(LATE_CHOICES_WAITING, '1');
    }
    if (error) {
      // Re-tentative unitaire : échecs mis en quarantaine, collisions enregistrées comme conflits
      await pushRowFallback(sb, cfg, rows, payload, markSynced, report, tenantId);
      if (rows.length < BATCH) break;
      continue;
    }

    const tx = db.transaction(() => {
      for (const r of rows) {
        if (cfg.singleton) markSynced.run(r.updated_at);
        else markSynced.run(r.id, r.updated_at);
        clearSyncFailure(cfg.local, String(r.id ?? '1'));
      }
    });
    tx();
    report.pushed += rows.length;
    if (rows.length < BATCH) break;
  }
}

/** Le Cloud connaît maintenant ces colonnes : la ligne, complétée par la réception, repartira avec le choix du poste. */
async function resendLateChoices(sb: SupabaseClient) {
  if (!getMeta(LATE_CHOICES_WAITING)) return;
  const { error } = await sb.from('tenant_settings').select('document_model, document_color').limit(1).abortSignal(requestSignal('modèle de document'));
  if (error) return;
  db.prepare('UPDATE settings SET updated_at = ? WHERE id = 1').run(new Date().toISOString());
  db.prepare('DELETE FROM sync_meta WHERE key = ?').run(LATE_CHOICES_WAITING);
}

async function pushTombstones(sb: SupabaseClient, tenantId: string, report: SyncReport) {
  const tombs = db.prepare('SELECT table_name, record_id FROM sync_tombstones').all() as Array<{ table_name: string; record_id: string }>;
  if (tombs.length === 0) return;
  const del = db.prepare('DELETE FROM sync_tombstones WHERE table_name = ? AND record_id = ?');

  const byTable = new Map<string, string[]>();
  for (const t of tombs) {
    if (ACCOUNTING_TABLES.has(t.table_name)) {
      // ADR-0035 / ADR-0089 : aucune suppression physique distante d'un document comptable.
      recordConflict({
        table: t.table_name,
        recordId: t.record_id,
        kind: 'tombstone_blocked',
        tenantId,
        detail: 'Suppression physique d’un document comptable refusée : suppression distante non effectuée (suppression logique uniquement).',
      });
      del.run(t.table_name, t.record_id);
      continue;
    }
    const list = byTable.get(t.table_name) ?? [];
    list.push(t.record_id);
    byTable.set(t.table_name, list);
  }

  for (const [table, ids] of byTable) {
    const cfg = SYNC_TABLES.find((c) => c.local === table);
    if (!cfg) continue;
    for (let i = 0; i < ids.length; i += BATCH) {
      const chunk = ids.slice(i, i + BATCH);
      const label = `delete ${cfg.remote}`;
      const signal = requestSignal(label);
      const { error } = await sb.from(cfg.remote).delete().eq('tenant_id', tenantId).in('id', chunk).abortSignal(signal);
      assertNotTimedOut(signal, label);
      if (error) throw new Error(`delete ${cfg.remote}: ${error.message}`);
      db.transaction(() => chunk.forEach((id) => del.run(table, id)))();
      report.deleted += chunk.length;
    }
  }
}

// ---------------------------------------------------------------------------
// PULL
// ---------------------------------------------------------------------------
/**
 * Applique une ligne distante (LWW). Ne supprime, ne renumérote et ne fusionne aucun document
 * comptable : une collision de numéro est enregistrée comme conflit (ADR-0089).
 */
function makeRowApplier(cfg: SyncTableConfig, tenantId: string, report: SyncReport) {
  const cols = localColumns(cfg.local);
  const snakeToLocal = new Map<string, string>();
  for (const c of cols) snakeToLocal.set(toSnake(c), c);
  const lateChoices = (LATE_CHOICES[cfg.local] ?? []).filter((c) => cols.includes(c));
  const selectExisting = db.prepare(`SELECT ${['updated_at', ...lateChoices].join(', ')} FROM ${cfg.local} WHERE ${cfg.singleton ? 'id = 1' : 'id = ?'}`);

  return (incoming: Record<string, unknown>): 'applied' | 'skipped' | 'conflict' => {
    const r = { ...incoming }; // la ligne distante d'origine sert au curseur : jamais modifiée
    try {
      if (NUMBERED_TABLES.has(cfg.local) && typeof r.number === 'string' && r.id) {
        const localDup = db
          .prepare(`SELECT id FROM ${cfg.local} WHERE number = ? AND id != ? LIMIT 1`)
          .get(String(r.number), String(r.id)) as { id: string } | undefined;
        if (localDup) {
          recordConflict({
            table: cfg.local,
            recordId: String(r.id),
            kind: 'pull_number_collision',
            otherId: localDup.id,
            number: String(r.number),
            tenantId,
            detail: 'Document distant portant un numéro déjà utilisé localement : non importé, aucune donnée modifiée.',
          });
          return 'conflict';
        }
      }

      // Anti-duplication clients & services (comportement inchangé) : un enregistrement local de même
      // LOWER(TRIM(name)) pour ce tenant reçoit la mise à jour au lieu de créer un doublon.
      if ((cfg.local === 'clients' || cfg.local === 'services') && typeof r.name === 'string' && r.name.trim() !== '') {
        const rawName = String(r.name).trim().toLowerCase();
        const localNameDup = db
          .prepare(`SELECT id FROM ${cfg.local} WHERE LOWER(TRIM(name)) = ? AND tenant_id = ? AND deletedAt IS NULL LIMIT 1`)
          .get(rawName, tenantId) as { id: string } | undefined;
        if (localNameDup && localNameDup.id !== String(r.id)) {
          r.id = localNameDup.id;
        }
      }

      const remoteUpdated = toIso(r.updated_at) ?? toIso(r.server_updated_at) ?? new Date().toISOString();
      const existing = (cfg.singleton ? selectExisting.get() : selectExisting.get(r.id)) as Record<string, string | null> | undefined;
      if (existing?.updated_at && toIso(existing.updated_at)! >= remoteUpdated) {
        // Le local est plus récent (ou identique) : Last-Write-Wins. Un choix qu'il n'a jamais fait est quand même repris.
        for (const c of lateChoices) {
          if (existing[c] == null && r[toSnake(c)] != null) db.prepare(`UPDATE ${cfg.local} SET ${c} = ? WHERE id = 1`).run(r[toSnake(c)]);
        }
        return 'skipped';
      }

      const values: Record<string, unknown> = {};
      for (const [snake, val] of Object.entries(r)) {
        const localCol = snakeToLocal.get(snake);
        if (!localCol || localCol === 'synced_at' || snake === 'server_updated_at') continue;
        if (isLocalSecretColumn(cfg.local, snake) || isLocalSecretColumn(cfg.local, localCol)) continue; // R1 : jamais écrasé depuis le Cloud
        if (cfg.singleton && localCol === 'id') continue;
        if (val == null && lateChoices.includes(localCol)) continue;
        values[localCol] = val;
      }
      if (cfg.singleton) values.id = 1;
      values.updated_at = remoteUpdated;
      values.synced_at = remoteUpdated;

      const names = Object.keys(values);
      const sql = `INSERT INTO ${cfg.local} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})
        ON CONFLICT(id) DO UPDATE SET ${names.filter((n) => n !== 'id').map((n) => `${n} = excluded.${n}`).join(', ')}`;
      db.prepare(sql).run(...names.map((n) => values[n] ?? null));
      clearSyncFailure(cfg.local, String(r.id ?? '1'));
      return 'applied';
    } catch (e: unknown) {
      // Contrainte : on isole la ligne en erreur dans sync_failures sans bloquer le reste de la table
      const errMsg = getErrorMessage(e);
      recordSyncFailure(cfg.local, String(r.id ?? '1'), errMsg);
      report.errors.push(`pull ${cfg.local}#${String(r.id ?? r.tenant_id)}: ${errMsg}`);
      return 'skipped';
    }
  };
}

/** Réimporte les documents distants dont le conflit d'import a été arbitré, avec leurs lignes et paiements. */
async function replayResolvedPullConflicts(sb: SupabaseClient, cfg: SyncTableConfig, tenantId: string, report: SyncReport) {
  if (!NUMBERED_TABLES.has(cfg.local)) return;
  const pending = db
    .prepare("SELECT record_id FROM sync_conflicts WHERE table_name = ? AND kind = 'pull_number_collision' AND resolved_at IS NOT NULL AND replayed_at IS NULL")
    .all(cfg.local) as Array<{ record_id: string }>;
  if (pending.length === 0) return;

  const applyParent = makeRowApplier(cfg, tenantId, report);
  const markReplayed = db.prepare("UPDATE sync_conflicts SET replayed_at = ? WHERE table_name = ? AND record_id = ? AND kind = 'pull_number_collision'");
  for (let i = 0; i < pending.length; i += BATCH) {
    const ids = pending.slice(i, i + BATCH).map((p) => p.record_id);
    const label = `réimport ${cfg.remote}`;
    const signal = requestSignal(label);
    const { data, error } = await sb.from(cfg.remote).select('*').eq('tenant_id', tenantId).in(cfg.remotePk, ids).abortSignal(signal);
    assertNotTimedOut(signal, label);
    if (error) throw new Error(`${label}: ${error.message}`);
    const replayed: string[] = [];
    db.transaction(() => {
      for (const r of (data ?? []) as Array<Record<string, unknown>>) {
        if (applyParent(r) === 'applied') {
          report.pulled++;
          replayed.push(String(r.id));
          markReplayed.run(new Date().toISOString(), cfg.local, String(r.id));
        }
      }
    })();
    if (replayed.length === 0) continue;

    for (const [childTable, rel] of Object.entries(CHILD_PARENT)) {
      if (rel.parent !== cfg.local) continue;
      const childCfg = SYNC_TABLES.find((c) => c.local === childTable);
      if (!childCfg) continue;
      const childLabel = `réimport ${childCfg.remote}`;
      const childSignal = requestSignal(childLabel);
      const childRes = await sb.from(childCfg.remote).select('*').eq('tenant_id', tenantId).in(rel.remoteFk, replayed).abortSignal(childSignal);
      assertNotTimedOut(childSignal, childLabel);
      if (childRes.error) throw new Error(`${childLabel}: ${childRes.error.message}`);
      const applyChild = makeRowApplier(childCfg, tenantId, report);
      db.transaction(() => {
        for (const r of (childRes.data ?? []) as Array<Record<string, unknown>>) {
          if (applyChild(r) === 'applied') report.pulled++;
        }
      })();
    }
  }
}

async function pullTable(sb: SupabaseClient, cfg: SyncTableConfig, tenantId: string, report: SyncReport) {
  await replayResolvedPullConflicts(sb, cfg, tenantId, report);

  const applyRow = makeRowApplier(cfg, tenantId, report);
  const cursorKey = `pull:${cfg.local}:${tenantId}`;
  let cursor = parseCursor(getMeta(cursorKey));

  for (let guard = 0; guard < 1000; guard++) {
    let q = sb
      .from(cfg.remote)
      .select('*')
      .eq('tenant_id', tenantId)
      .order('server_updated_at', { ascending: true })
      .order(cfg.remotePk, { ascending: true })
      .limit(PULL_PAGE);

    if (cursor) {
      if (cursor.id) {
        q = q.or(`server_updated_at.gt.${cursor.ts},and(server_updated_at.eq.${cursor.ts},${cfg.remotePk}.gt.${cursor.id})`);
      } else {
        q = q.gt('server_updated_at', cursor.ts);
      }
    }

    const label = `pull ${cfg.remote}`;
    const signal = requestSignal(label);
    const { data, error } = await q.abortSignal(signal);
    assertNotTimedOut(signal, label);
    if (error) throw new Error(`pull ${cfg.remote}: ${error.message}`);
    const rows = (data ?? []) as Array<Record<string, unknown>>;
    if (rows.length === 0) break;

    db.transaction(() => {
      for (const r of rows) {
        if (applyRow(r) === 'applied') report.pulled++;
        else report.skipped++;
      }
    })();

    const last = rows[rows.length - 1];
    const lastTs = toIso(last.server_updated_at) ?? toIso(last.updated_at) ?? new Date().toISOString();
    const lastId = String(last[cfg.remotePk] ?? last.id ?? '');
    cursor = { ts: lastTs, id: lastId };
    setMeta(cursorKey, JSON.stringify(cursor));
    if (rows.length < PULL_PAGE) break;
  }
}

// ---------------------------------------------------------------------------
// CANAL DESCENDANT HUB -> DESKTOP (Annonces & Drapeaux - Lot H / H1)
// ---------------------------------------------------------------------------
/** Échéance à appliquer sur le poste : date de licence, ou fin d'essai pour une organisation à l'essai. */
export function licenceDeadline(tenant: { status?: string | null; license_expires_at?: string | null; trial_ends_at?: string | null }): string | null {
  return tenant.license_expires_at || (tenant.status === 'trial' ? tenant.trial_ends_at : null) || null;
}

/**
 * Les annonces et drapeaux retirés dans le Hub (suspendus, supprimés, terminés) ne sont plus renvoyés par le Cloud :
 * après une lecture réussie, le cache du poste est aligné sur la réponse, sinon ils restaient affichés pour toujours.
 */
export async function pullHubChannel(sb: SupabaseClient, tenantId: string, report: SyncReport): Promise<void> {
  try {
    const nowIso = new Date().toISOString();
    // 1. Annonces visibles pour ce tenant ou globales
    const { data: announcements, error: annError } = await sb
      .from('announcements')
      .select('*')
      .or(`target_tenant_id.is.null,target_tenant_id.eq.${tenantId}`)
      .eq('is_active', true)
      .lte('starts_at', nowIso);

    if (!annError && Array.isArray(announcements)) {
      const visible = announcements.filter((ann) => !(ann.ends_at && new Date(ann.ends_at).getTime() < Date.now()));
      for (const ann of visible) saveHubCache('announcement', ann.id, ann);
      retainHubCache('announcement', visible.map((ann) => String(ann.id)));
    }

    // 2. Drapeaux de fonctionnalités (tenant_flags)
    const { data: flags, error: flagError } = await sb
      .from('tenant_flags')
      .select('*')
      .eq('tenant_id', tenantId);

    if (!flagError && Array.isArray(flags)) {
      for (const flag of flags) {
        saveHubCache('flag', flag.flag_key, flag);
      }
      retainHubCache('flag', flags.map((flag) => String(flag.flag_key)));
    }
  } catch (err: unknown) {
    report.errors.push(`pullHubChannel: ${getErrorMessage(err)}`);
  }
}

// ---------------------------------------------------------------------------
// API publique (avec verrou global persistant & cooldown anti-concurrence)
// ---------------------------------------------------------------------------
export interface GlobalSyncLockState {
  isSyncRunning: boolean;
  lastSyncTimestamp: number;
  resetVersion: number;
}

const globalForSync = globalThis as unknown as {
  __facturierCloudSyncLock?: GlobalSyncLockState;
  __facturierActionSyncLock?: GlobalSyncLockState;
};

export function getCloudSyncLockState(): GlobalSyncLockState {
  if (!globalForSync.__facturierCloudSyncLock) {
    globalForSync.__facturierCloudSyncLock = {
      isSyncRunning: false,
      lastSyncTimestamp: 0,
      resetVersion: 0,
    };
  }
  return globalForSync.__facturierCloudSyncLock;
}

export function getActionSyncLockState(): GlobalSyncLockState {
  if (!globalForSync.__facturierActionSyncLock) {
    globalForSync.__facturierActionSyncLock = {
      isSyncRunning: false,
      lastSyncTimestamp: 0,
      resetVersion: 0,
    };
  }
  return globalForSync.__facturierActionSyncLock;
}

/** Réinitialise les verrous et cooldowns de synchronisation (réservé aux tests). */
export function resetCloudSyncLockForTests(): void {
  const serviceLock = getCloudSyncLockState();
  serviceLock.isSyncRunning = false;
  serviceLock.lastSyncTimestamp = 0;
  serviceLock.resetVersion += 1;

  const actionLock = getActionSyncLockState();
  actionLock.isSyncRunning = false;
  actionLock.lastSyncTimestamp = 0;
  actionLock.resetVersion += 1;
}

function createSkippedReport(reason: 'already_running' | 'cooldown'): SyncReport {
  return {
    status: 'skipped',
    reason,
    tenantId: '',
    pushed: 0,
    pulled: 0,
    deleted: 0,
    skipped: 0,
    errors: [],
  };
}

export async function syncWithCloud(
  accessToken: string,
  local: LocalSyncIdentity,
  options?: { force?: boolean }
): Promise<SyncReport> {
  const lock = getCloudSyncLockState();
  if (lock.isSyncRunning) {
    return createSkippedReport('already_running');
  }
  if (!options?.force && lock.lastSyncTimestamp > 0 && Date.now() - lock.lastSyncTimestamp < SYNC_COOLDOWN_MS) {
    return createSkippedReport('cooldown');
  }

  lock.isSyncRunning = true;
  const syncStartTime = Date.now();
  syncDeadline = syncStartTime + timeouts.totalMs;
  try {
    const sb = clientWithToken(accessToken);
    const ctx = await withTimeout(resolveContext(sb, accessToken, local), 15000, 'contexte');
    const report: SyncReport = { status: 'completed', tenantId: ctx.tenantId, pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] };

    // Dérive d'horloge et diagnostic d'isolation tenant
    const drift = await withTimeout(measureClockDrift(), timeouts.requestMs, 'horloge').catch(() => null);
    if (drift !== null && Math.abs(drift) > 120_000) {
      report.errors.push(`Avertissement : Dérive d'horloge de ${Math.round(drift / 1000)}s détectée avec le serveur cloud.`);
    }
    checkTenantIsolation();
    ensureSyncConflictsTable(db);

    // (Mission 06, ADR-0089) Plus aucun « nettoyage » ici : la synchronisation ne supprime,
    // ne renumérote et ne fait reculer aucune donnée comptable. Les anomalies sont signalées
    // (sync_conflicts, scripts/diagnose-invoices-without-lines.ts) et arbitrées par un humain.

    // 0) Comptes Cloud en attente (membres créés hors-ligne sur le Desktop)
    if (ctx.role === 'admin') {
      try {
        const pm = await withTimeout(processPendingMembers(accessToken), 30000, 'membres');
        report.errors.push(...pm.errors);
      } catch (e: unknown) {
        report.errors.push(getErrorMessage(e));
      }
    }

    // 1) PUSH en parallèle par groupes (parents, puis enfants), puis suppressions
    const baseTables = SYNC_TABLES.filter(c => !c.local.includes('items') && c.local !== 'payments');
    const itemTables = SYNC_TABLES.filter(c => c.local.includes('items') || c.local === 'payments');

    const pushPromises = baseTables.map(cfg => pushTable(sb, cfg, ctx.tenantId, report).catch(e => report.errors.push(getErrorMessage(e))));
    await Promise.allSettled(pushPromises);

    const pushChildPromises = itemTables.map(cfg => pushTable(sb, cfg, ctx.tenantId, report).catch(e => report.errors.push(getErrorMessage(e))));
    await Promise.allSettled(pushChildPromises);

    try {
      await pushTombstones(sb, ctx.tenantId, report);
    } catch (e: unknown) {
      report.errors.push(getErrorMessage(e));
    }

    // 2) PULL en parallèle par groupes (parents, puis enfants)
    const pullPromises = baseTables.map(cfg => pullTable(sb, cfg, ctx.tenantId, report).catch(e => report.errors.push(getErrorMessage(e))));
    await Promise.allSettled(pullPromises);

    const pullChildPromises = itemTables.map(cfg => pullTable(sb, cfg, ctx.tenantId, report).catch(e => report.errors.push(getErrorMessage(e))));
    await Promise.allSettled(pullChildPromises);
    await resendLateChoices(sb).catch(() => {}); // nouvel essai au prochain cycle

    // 3) Canal descendant Hub (annonces et drapeaux de fonctionnalités - H1)
    try {
      await withTimeout(pullHubChannel(sb, ctx.tenantId, report), timeouts.requestMs, 'canal Hub');
    } catch (e: unknown) {
      report.errors.push(getErrorMessage(e));
    }

    report.conflicts = countOpenConflicts();
    setMeta('last_sync_at', new Date().toISOString());

    // Télémétrie technique Hub (best-effort, non-bloquante)
    const durationMs = Date.now() - syncStartTime;
    await withTimeout(sendSyncTelemetry(sb, report, durationMs), timeouts.requestMs, 'télémétrie').catch(() => {});

    return report;
  } finally {
    syncDeadline = 0;
    lock.lastSyncTimestamp = Date.now();
    lock.isSyncRunning = false;
  }
}

/**
 * Setup : crée le compte admin dans Supabase Auth + tenant (RPC provision_tenant).
 * Best-effort : si le réseau est absent ou si la confirmation e-mail est requise,
 * le provisioning est repris automatiquement à la première synchronisation connectée.
 */
export async function provisionCloudAccount(input: {
  email: string;
  password: string;
  name: string;
  phone?: string | null;
  companyName: string;
  localTenantId?: string | null;
}): Promise<{ status: 'done' | 'queued'; tenantId?: string }> {
  try {
    const { url, anon } = env();
    const sb = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

    let session = null as Awaited<ReturnType<typeof sb.auth.signUp>>['data']['session'];
    const signUp = await withTimeout(
      sb.auth.signUp({ email: input.email, password: input.password, options: { data: { full_name: input.name } } }),
      10000,
      'signUp'
    );
    session = signUp.data.session;

    if (!session) {
      // Compte déjà existant ? tentative de connexion directe.
      const signIn = await withTimeout(sb.auth.signInWithPassword({ email: input.email, password: input.password }), 10000, 'signIn');
      session = signIn.data.session;
    }
    if (!session) return { status: 'queued' }; // confirmation e-mail requise

    const authed = clientWithToken(session.access_token);
    const { data: rpcTenantId, error } = await withTimeout(
      Promise.resolve(
        authed.rpc('provision_tenant', {
          p_company_name: input.companyName,
          p_full_name: input.name,
          p_phone: input.phone || null,
        })
      ),
      10000,
      'provision_tenant'
    );
    if (error) return { status: 'queued' };

    const cloudTenantId = rpcTenantId ? String(rpcTenantId) : undefined;
    if (cloudTenantId) {
      reconcileLocalTenantId(cloudTenantId, input.localTenantId);
    }

    return { status: 'done', tenantId: cloudTenantId };
  } catch (e) {
    console.warn('[CloudSync] Provisioning différé :', (e as Error)?.message);
    return { status: 'queued' };
  }
}
