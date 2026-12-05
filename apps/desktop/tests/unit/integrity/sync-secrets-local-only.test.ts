/**
 * R1 (complément de l'ADR-0098, SEC-06) — le mot de passe SMTP (et toute clé d'IA rangée dans les paramètres)
 * reste exclusivement sur le poste :
 *  - push : jamais envoyé à Supabase (`tenant_settings`) ;
 *  - pull : jamais remplacé par une valeur venue du Cloud, même si la colonne distante existe.
 * VRAI CloudSyncService, cloud simulé (FakeCloud), base temporaire dans le dossier temporaire du système.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import type Database from 'better-sqlite3';
import { FakeCloud, createInstallation, makeWorkDir } from '../../helpers/fake-supabase';

vi.mock('@/lib/db', () => {
  const cur = () => (globalThis as any).__integrityDb;
  const proxy = new Proxy({}, { get(_t, prop) { const d = cur(); const v = d[prop]; return typeof v === 'function' ? v.bind(d) : v; } });
  return { default: proxy, prepareCached: (sql: string) => cur().prepare(sql) };
});
vi.mock('@supabase/supabase-js', () => ({ createClient: () => (globalThis as any).__integrityCloud.client() }));
vi.mock('@/lib/sync/cloudMembers', () => ({ processPendingMembers: async () => ({ errors: [] }) }));
vi.mock('@/lib/sync/TelemetryReporter', () => ({ sendSyncTelemetry: async () => {} }));

const T = 'aaaaaaaa-0000-4000-a000-000000000051';
const U = { id: 'b0000000-0000-4000-8000-000000000051', email: 'admin@test.local' };
const LOCAL_SECRET = 'secret-smtp-local-R1-0123';
const CLOUD_SECRET = 'secret-smtp-venu-du-cloud-R1';

async function sync(db: Database.Database, cloud: FakeCloud) {
  (globalThis as any).__integrityDb = db;
  (globalThis as any).__integrityCloud = cloud;
  const svc = await import('@/lib/sync/CloudSyncService');
  svc.resetCloudSyncLockForTests();
  return svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
}

describe('R1 — secrets des paramètres exclusivement locaux', () => {
  let C: Database.Database;
  let cloud: FakeCloud;

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } }));
    cloud = new FakeCloud(T, U);
    C = await createInstallation(makeWorkDir('secrets-locaux'), 'installation-R1', T, U.id);
    C.prepare("UPDATE settings SET smtpHost = 'smtp.exemple.test', smtpUser = 'compte@exemple.test', smtpPass = ?, synced_at = NULL WHERE id = 1").run(LOCAL_SECRET);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    C?.close();
  });

  it('push : la ligne des paramètres part vers tenant_settings sans le mot de passe SMTP', async () => {
    await sync(C, cloud);
    const pushed = cloud.rows('tenant_settings');
    expect(pushed.length, 'les paramètres doivent bien être envoyés (contrôle positif)').toBe(1);
    expect(pushed[0].company_name).toBe('Entreprise de test');
    expect(pushed[0]).not.toHaveProperty('smtp_pass');
    expect(pushed[0]).not.toHaveProperty('smtpPass');
    expect(JSON.stringify(pushed)).not.toContain(LOCAL_SECRET);
  });

  it('pull : une valeur smtp_pass présente dans le Cloud ne remplace jamais le mot de passe local', async () => {
    // Paramètres locaux déjà envoyés et plus anciens : la synchronisation (push puis pull) ne pousse rien
    // et applique la ligne distante, plus récente (Last-Write-Wins).
    C.prepare("UPDATE settings SET updated_at = '2026-01-01T00:00:00.000Z', synced_at = '2026-01-01T00:00:00.000Z' WHERE id = 1").run();
    cloud.rows('tenant_settings').push({
      tenant_id: T,
      company_name: 'Nom venu du Cloud',
      smtp_pass: CLOUD_SECRET,
      updated_at: '2099-01-01T00:00:00.000Z',
      server_updated_at: '2099-01-01T00:00:00.000Z',
    });
    await sync(C, cloud);
    const row = C.prepare('SELECT companyName, smtpPass FROM settings WHERE id = 1').get() as { companyName: string; smtpPass: string };
    expect(row.companyName, 'les autres champs sont bien appliqués (contrôle positif)').toBe('Nom venu du Cloud');
    expect(row.smtpPass).toBe(LOCAL_SECRET);
  });
});
