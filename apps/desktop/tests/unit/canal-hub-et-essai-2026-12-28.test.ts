// @vitest-environment node
/**
 * ADR-0106 — lien poste / Cloud : annonces et drapeaux retirés dans le Hub, fin de la période d'essai,
 * et statuts de documents acceptés par le Cloud.
 */
import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import db from '@/lib/db';
import { getActiveAnnouncements, isFlagEnabled, saveHubCache } from '@/lib/api/hub-cache';
import { getLicenseStatus, updateCachedLicenseStatus } from '@/lib/api/license';
import { licenceDeadline, pullHubChannel, type SyncReport } from '@/lib/sync/CloudSyncService';

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const report = (): SyncReport => ({ status: 'completed', tenantId: 't1', pushed: 0, pulled: 0, deleted: 0, skipped: 0, errors: [] });

type Answer = { data: unknown[] | null; error: { message: string } | null };
function hub(answers: Record<string, Answer>): SupabaseClient {
  const chain = (table: string) => {
    const c: Record<string, unknown> = {};
    for (const m of ['select', 'or', 'eq', 'lte']) c[m] = () => c;
    c.then = (resolve: (v: Answer) => unknown) => Promise.resolve(answers[table]).then(resolve);
    return c;
  };
  return { from: chain } as unknown as SupabaseClient;
}
const annonce = (id: string, extra: Record<string, unknown> = {}) => ({
  id, title: `Annonce ${id}`, body: 'Texte', level: 'info', is_active: true, starts_at: at(-1), ends_at: null, created_at: at(-1), ...extra,
});

describe('canal du Hub', () => {
  beforeEach(() => { db.prepare('DELETE FROM hub_cache').run(); });

  it("retire du poste l'annonce et le drapeau que le Hub ne renvoie plus", async () => {
    saveHubCache('announcement', 'ancienne', annonce('ancienne'));
    saveHubCache('flag', 'ancien', { flag_key: 'ancien', enabled: true });
    await pullHubChannel(hub({
      announcements: { data: [annonce('nouvelle')], error: null },
      tenant_flags: { data: [{ flag_key: 'nouveau', enabled: true }], error: null },
    }), 't1', report());
    expect(getActiveAnnouncements().map((a) => a.id)).toEqual(['nouvelle']);
    expect(isFlagEnabled('ancien')).toBe(false);
    expect(isFlagEnabled('nouveau')).toBe(true);
  });

  it('garde le cache quand la lecture échoue (panne, coupure)', async () => {
    saveHubCache('announcement', 'gardee', annonce('gardee'));
    saveHubCache('flag', 'garde', { flag_key: 'garde', enabled: true });
    const failed: Answer = { data: null, error: { message: 'coupure' } };
    await pullHubChannel(hub({ announcements: failed, tenant_flags: failed }), 't1', report());
    expect(getActiveAnnouncements().map((a) => a.id)).toEqual(['gardee']);
    expect(isFlagEnabled('garde')).toBe(true);
  });

  it('compare les dates comme des instants, quel que soit leur format', () => {
    const inOneHour = new Date(Date.now() + 3_600_000);
    // Même instant écrit avec le décalage du Gabon : en texte, il se comparait à l'heure UTC et finissait trop tôt ou trop tard.
    const local = new Date(inOneHour.getTime() + 3_600_000).toISOString().replace(/\.\d+Z$/, '+01:00');
    saveHubCache('announcement', 'a', annonce('a', { ends_at: local }));
    const past = new Date(Date.now() - 1_800_000 + 3_600_000).toISOString().replace(/\.\d+Z$/, '+01:00');
    saveHubCache('announcement', 'b', annonce('b', { ends_at: past }));
    expect(getActiveAnnouncements().map((a) => a.id)).toEqual(['a']);
  });
});

describe("période d'essai", () => {
  const T = 'tenant-essai-0106';
  beforeEach(() => { db.prepare("DELETE FROM sync_meta WHERE key LIKE 'license:%'").run(); });
  const poste = (tenant: Parameters<typeof licenceDeadline>[0]) => {
    updateCachedLicenseStatus(T, tenant.status as 'trial', licenceDeadline(tenant));
    return getLicenseStatus(T);
  };

  it("l'échéance d'une organisation à l'essai est la fin d'essai, sauf si une licence a déjà une date", () => {
    expect(licenceDeadline({ status: 'trial', license_expires_at: null, trial_ends_at: 'E' })).toBe('E');
    expect(licenceDeadline({ status: 'trial', license_expires_at: 'L', trial_ends_at: 'E' })).toBe('L');
    expect(licenceDeadline({ status: 'active', license_expires_at: null, trial_ends_at: 'E' }), 'cliente sans échéance : illimitée').toBeNull();
  });

  it("prévient avant la fin de l'essai, laisse 7 jours de grâce, puis passe en consultation", () => {
    const bientot = poste({ status: 'trial', trial_ends_at: at(5) });
    expect(bientot.isReadOnly).toBe(false);
    expect(bientot.message).toMatch(/période d'essai se termine dans 5 jour/);
    const grace = poste({ status: 'trial', trial_ends_at: at(-3) });
    expect(grace.isInGracePeriod).toBe(true);
    expect(grace.message).toMatch(/période d'essai s'est terminée/);
    const fini = poste({ status: 'trial', trial_ends_at: at(-20) });
    expect(fini.isReadOnly).toBe(true);
    expect(fini.message).toMatch(/^Période d'essai terminée/);
  });

  it("une organisation cliente ne devient pas « expirée » à cause de son ancien essai", () => {
    expect(poste({ status: 'active', trial_ends_at: at(-400) }).isReadOnly).toBe(false);
  });
});

describe('statuts de documents : le Cloud accepte tout ce que le poste enregistre', () => {
  const sql = fs.readFileSync(path.resolve(__dirname, '../../../../supabase/migrations/20261228140000_document_draft_status.sql'), 'utf8');
  const list = (text: string) => [...text.matchAll(/'([^']+)'/g)].map((m) => m[1]).sort();
  for (const [table, constraint] of [['invoices', 'check_invoices_status'], ['quotes', 'check_quotes_status']] as const) {
    it(table, () => {
      const { sql: local } = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name = ?").get(table) as { sql: string };
      const localList = /CHECK\s*\(\s*status IN \(([^)]*)\)/i.exec(local)?.[1];
      const cloudList = new RegExp(`add constraint ${constraint}\\s+check \\(status in \\(([^)]*)\\)`, 'i').exec(sql)?.[1];
      expect(localList).toBeTruthy();
      expect(list(cloudList || '')).toEqual(list(localList || ''));
    });
  }
});
