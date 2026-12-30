// @vitest-environment node
/**
 * Modèle et couleur de la feuille A4 (ADR-0110) partagés entre les postes d'une entreprise.
 *  - Le choix d'un poste arrive sur les autres ; un poste qui n'a jamais choisi n'efface pas celui d'un autre.
 *  - Un Cloud sans les colonnes `document_model` et `document_color` ne bloque pas les autres paramètres, et le choix part
 *    de lui-même une fois la migration appliquée.
 * VRAI CloudSyncService, cloud simulé (FakeCloud), bases temporaires.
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

const T = 'aaaaaaaa-0000-4000-a000-000000000110';
const U = { id: 'b0000000-0000-4000-8000-000000000110', email: 'admin@test.local' };

async function sync(db: Database.Database, cloud: FakeCloud) {
  (globalThis as any).__integrityDb = db;
  (globalThis as any).__integrityCloud = cloud;
  const svc = await import('@/lib/sync/CloudSyncService');
  svc.resetCloudSyncLockForTests();
  const report = await svc.syncWithCloud('jeton-test', { userId: U.id, localTenantId: T }, { force: true });
  // L'horodatage d'un poste est à la milliseconde : deux changements successifs ne doivent pas tomber sur la même.
  await new Promise((resolve) => setTimeout(resolve, 5));
  return report;
}

const look = (db: Database.Database) =>
  db.prepare('SELECT documentModel, documentColor, phone FROM settings WHERE id = 1').get() as { documentModel: string | null; documentColor: string | null; phone: string | null };
const choose = (db: Database.Database, model: string, color: string) =>
  db.prepare('UPDATE settings SET documentModel = ?, documentColor = ? WHERE id = 1').run(model, color);
const setPhone = (db: Database.Database, phone: string) => db.prepare('UPDATE settings SET phone = ? WHERE id = 1').run(phone);

describe('Modèle de document partagé entre postes', () => {
  let A: Database.Database;
  let B: Database.Database;
  let cloud: FakeCloud;

  beforeEach(async () => {
    vi.stubGlobal('fetch', async () => new Response('', { status: 200, headers: { date: new Date().toUTCString() } }));
    const dir = makeWorkDir('modele-document');
    cloud = new FakeCloud(T, U);
    A = await createInstallation(dir, 'installation-A', T, U.id);
    B = await createInstallation(dir, 'installation-B', T, U.id);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    A?.close();
    B?.close();
  });

  it('un poste sans choix n’envoie pas de valeur vide', async () => {
    await sync(A, cloud);
    expect(cloud.rows('tenant_settings')).toHaveLength(1);
    expect(cloud.rows('tenant_settings')[0]).not.toHaveProperty('document_model');
    expect(cloud.rows('tenant_settings')[0]).not.toHaveProperty('document_color');
  });

  it('le choix d’un poste arrive sur l’autre, et son retour à la couleur du modèle aussi', async () => {
    await sync(A, cloud);
    await sync(B, cloud);
    choose(A, 'bandeau', '#0f5c4d');
    await sync(A, cloud);
    await sync(B, cloud);
    expect(look(B)).toMatchObject({ documentModel: 'bandeau', documentColor: '#0f5c4d' });

    choose(B, 'classique', 'auto');
    await sync(B, cloud);
    await sync(A, cloud);
    expect(look(A)).toMatchObject({ documentModel: 'classique', documentColor: 'auto' });
  });

  it('un autre réglage enregistré sur un poste qui n’a jamais choisi ne défait pas le choix', async () => {
    await sync(A, cloud);
    await sync(B, cloud);
    choose(A, 'registre', '#7c1f3f');
    await sync(A, cloud);
    setPhone(B, '+241 01 02 03 04'); // B n'a pas encore reçu le choix de A, et sa ligne est plus récente
    await sync(B, cloud);
    await sync(A, cloud);
    const expected = { documentModel: 'registre', documentColor: '#7c1f3f', phone: '+241 01 02 03 04' };
    expect(cloud.rows('tenant_settings')[0]).toMatchObject({ document_model: 'registre', document_color: '#7c1f3f', phone: '+241 01 02 03 04' });
    expect(look(A)).toEqual(expected);
    expect(look(B)).toEqual(expected);
  });

  it('une valeur vide venue du Cloud n’efface pas le choix du poste', async () => {
    await sync(A, cloud);
    choose(A, 'elegant', 'auto');
    A.prepare("UPDATE settings SET updated_at = '2026-01-01T00:00:00.000Z', synced_at = '2026-01-01T00:00:00.000Z' WHERE id = 1").run();
    Object.assign(cloud.rows('tenant_settings')[0], {
      phone: '+241 05 06 07 08', document_model: null, document_color: null,
      updated_at: '2099-01-01T00:00:00.000Z', server_updated_at: '2099-01-01T00:00:00.000Z',
    });
    await sync(A, cloud);
    expect(look(A)).toEqual({ documentModel: 'elegant', documentColor: 'auto', phone: '+241 05 06 07 08' });
  });

  it('un Cloud pas encore migré reçoit les autres paramètres, puis le choix après la migration', async () => {
    cloud.unknownColumns = { tenant_settings: ['document_model', 'document_color'] };
    choose(A, 'colonne', '#55308d');
    setPhone(A, '+241 09 10 11 12');
    const before = await sync(A, cloud);
    expect(before.errors.filter((error) => error.includes('tenant_settings'))).toEqual([]);
    expect(cloud.rows('tenant_settings')[0]).toMatchObject({ phone: '+241 09 10 11 12' });
    expect(cloud.rows('tenant_settings')[0]).not.toHaveProperty('document_model');
    expect(A.prepare('SELECT COUNT(*) AS n FROM sync_failures').get()).toEqual({ n: 0 });
    // Rien ne tourne en rond en attendant la migration : la ligne n'est pas renvoyée à chaque synchronisation.
    const waiting = cloud.calls.length;
    await sync(A, cloud);
    expect(cloud.calls.slice(waiting).filter((call) => call.op === 'upsert' && call.table === 'tenant_settings')).toEqual([]);

    // Entre-temps, l'autre poste a changé un réglage ; puis la migration est appliquée.
    await sync(B, cloud);
    setPhone(B, '+241 13 14 15 16');
    await sync(B, cloud);
    cloud.unknownColumns = {};
    cloud.rows('tenant_settings')[0].document_model = null;
    cloud.rows('tenant_settings')[0].document_color = null;

    await sync(A, cloud);
    await sync(A, cloud);
    await sync(B, cloud);
    const expected = { documentModel: 'colonne', documentColor: '#55308d', phone: '+241 13 14 15 16' };
    expect(look(A)).toEqual(expected);
    expect(look(B)).toEqual(expected);
    // Une fois envoyé, le choix ne repart plus.
    const settled = cloud.calls.length;
    await sync(A, cloud);
    await sync(B, cloud);
    expect(cloud.calls.slice(settled).filter((call) => call.op === 'upsert' && call.table === 'tenant_settings')).toEqual([]);
  });
});
