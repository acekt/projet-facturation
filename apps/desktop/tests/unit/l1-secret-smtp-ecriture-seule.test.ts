/**
 * Lot L1 (ADR-0098) — SEC-06 : le mot de passe SMTP est un secret en ÉCRITURE SEULE.
 *  - Aucune action ne le renvoie, quel que soit le rôle (administrateur compris) : seul l'indicateur
 *    `smtpPassConfigured` est exposé.
 *  - Un enregistrement avec un mot de passe vide ou absent CONSERVE celui qui est enregistré.
 *  - Seul l'administrateur peut le remplacer.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { getSettings, updateSettings } from '@/app/actions/settings.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-l1-smtp';
const ADMIN = { userId: 'admin-l1', name: 'Admin L1', role: 'admin', tenantId: TENANT };
const OPERATOR = { userId: 'op-l1', name: 'Opérateur L1', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const SECRET = 'secret-smtp-fictif-L1';
const storedPass = () => (db.prepare('SELECT smtpPass FROM settings WHERE id = 1').get() as { smtpPass: string | null }).smtpPass;

const BASE = {
  companyName: 'Société fictive L1', legalForm: 'SARL', tvaRate: 18, tpsRate: 9.5, cssRate: 1,
  invoicePrefix: 'FAC', quotePrefix: 'DEV', companyCode: 'TST', sessionTimeout: 60,
};

beforeEach(() => {
  db.prepare('DELETE FROM settings').run();
  db.prepare(`INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, smtpHost, smtpUser, smtpPass)
    VALUES (1, 'Société fictive L1', 18, 9.5, 1, 'FAC', 'DEV', 'TST', 'smtp.exemple.test', 'compte@exemple.test', ?)`).run(SECRET);
  db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-l1', 'admin_l1', 'hash', 'Admin L1', 'admin@l1.test', 'admin', 1, '${TENANT}'),
    ('op-l1', 'op_l1', 'hash', 'Opérateur L1', 'op@l1.test', 'user', 1, '${TENANT}')`).run();
});

describe('SEC-06 — getSettings ne renvoie jamais le mot de passe SMTP', () => {
  it.each([
    ['opérateur', OPERATOR],
    ['administrateur', ADMIN],
  ])('%s : pas de smtpPass, seulement l\'indicateur « configuré »', async (_label, who) => {
    actAs(who);
    const res = await getSettings();
    expect(res.success).toBe(true);
    const data = (res as unknown as { data: Record<string, unknown> }).data;
    expect(data).not.toHaveProperty('smtpPass');
    expect(JSON.stringify(res)).not.toContain(SECRET);
    expect(data.smtpPassConfigured).toBe(true);
  });

  it('aucun mot de passe enregistré : indicateur à false', async () => {
    db.prepare('UPDATE settings SET smtpPass = NULL WHERE id = 1').run();
    actAs(ADMIN);
    const res = await getSettings();
    expect((res as unknown as { data: Record<string, unknown> }).data.smtpPassConfigured).toBe(false);
  });
});

describe('SEC-06 — updateSettings : écriture seule', () => {
  it('mot de passe vide : le mot de passe enregistré est conservé, et la réponse ne le contient pas', async () => {
    actAs(ADMIN);
    const res = await updateSettings({ ...BASE, smtpHost: 'smtp.exemple.test', smtpUser: 'compte@exemple.test', smtpPass: '' } as Parameters<typeof updateSettings>[0]);
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(storedPass()).toBe(SECRET);
    expect(JSON.stringify(res)).not.toContain(SECRET);
  });

  it('mot de passe absent : le mot de passe enregistré est conservé', async () => {
    actAs(ADMIN);
    const res = await updateSettings({ ...BASE } as Parameters<typeof updateSettings>[0]);
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(storedPass()).toBe(SECRET);
  });

  it('nouveau mot de passe fourni par l\'administrateur : il remplace l\'ancien', async () => {
    actAs(ADMIN);
    const res = await updateSettings({ ...BASE, smtpPass: 'nouveau-secret-fictif' } as Parameters<typeof updateSettings>[0]);
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(storedPass()).toBe('nouveau-secret-fictif');
    expect(JSON.stringify(res)).not.toContain('nouveau-secret-fictif');
  });

  it('opérateur : modification refusée, mot de passe inchangé', async () => {
    actAs(OPERATOR);
    const res = await updateSettings({ ...BASE, smtpPass: 'tentative-operateur' } as Parameters<typeof updateSettings>[0]);
    expect(res.success).toBe(false);
    expect(storedPass()).toBe(SECRET);
  });
});
