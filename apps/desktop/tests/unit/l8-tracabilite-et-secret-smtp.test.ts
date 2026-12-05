/**
 * Lot L8 (ADR-0101) — traçabilité et secret SMTP :
 *  - S4 : effacement explicite du mot de passe SMTP, réservé à l'administrateur et journalisé ;
 *  - T6 : le journal d'un changement de rôle indique l'ancien et le nouveau rôle ;
 *  - T4 / BD-08 : un auteur inconnu n'est jamais remplacé par le premier administrateur ;
 *  - M3 : le test de connexion SMTP n'envoie le mot de passe enregistré qu'à l'hôte et à l'identifiant enregistrés.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { clearSmtpPasswordAction } from '@/app/actions/settings.actions';
import { updateUser } from '@/app/actions/user.actions';
import { resolveValidLocalUserId } from '@/lib/services/InvoiceService';
import { testSmtpConnectionAction } from '@/app/actions/share.actions';
import * as smtpMailer from '@/lib/services/SmtpMailer';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));
// Aucun appel réseau : la vérification SMTP est simulée, on contrôle seulement ce qui lui serait transmis.
vi.mock('@/lib/services/SmtpMailer', () => ({
  verifySmtpConnection: vi.fn().mockResolvedValue({ verified: true }),
  sendSmtpMail: vi.fn(),
}));

const TENANT = 'tenant-l8';
const ADMIN = { userId: 'admin-l8', name: 'Admin L8', role: 'admin', tenantId: TENANT };
const OPERATOR = { userId: 'op-l8', name: 'Opérateur L8', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const SECRET = 'secret-smtp-fictif-L8';
const storedPass = () => (db.prepare('SELECT smtpPass FROM settings WHERE id = 1').get() as { smtpPass: string | null }).smtpPass;
const lastAudit = (entityType: string) =>
  db.prepare('SELECT action, details, userId FROM audit_logs WHERE entityType = ? ORDER BY rowid DESC LIMIT 1').get(entityType) as
    | { action: string; details: string; userId: string }
    | undefined;

beforeEach(() => {
  db.prepare('DELETE FROM audit_logs').run();
  db.prepare('DELETE FROM settings').run();
  db.prepare(`INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, smtpHost, smtpUser, smtpPass)
    VALUES (1, 'Société fictive L8', 18, 9.5, 1, 'FAC', 'DEV', 'TST', 'smtp.exemple.test', 'compte@exemple.test', ?)`).run(SECRET);
  db.prepare('DELETE FROM users').run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-l8', 'admin_l8', 'hash', 'Admin L8', 'admin@l8.test', 'admin', 1, '${TENANT}'),
    ('admin2-l8', 'admin2_l8', 'hash', 'Second admin L8', 'admin2@l8.test', 'admin', 1, '${TENANT}'),
    ('op-l8', 'op_l8', 'hash', 'Opérateur L8', 'op@l8.test', 'user', 1, '${TENANT}')`).run();
});

describe('S4 — effacement explicite du mot de passe SMTP', () => {
  it("l'administrateur efface le mot de passe ; l'action est journalisée et ne renvoie aucun secret", async () => {
    actAs(ADMIN);
    const res = await clearSmtpPasswordAction();
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(storedPass()).toBeNull();
    expect((res as unknown as { data: Record<string, unknown> }).data.smtpPassConfigured).toBe(false);
    expect(JSON.stringify(res)).not.toContain(SECRET);
    const audit = lastAudit('settings');
    expect(audit?.details).toBe('Mot de passe SMTP supprimé');
    expect(audit?.userId).toBe('admin-l8');
  });

  it("l'opérateur ne peut pas effacer le mot de passe", async () => {
    actAs(OPERATOR);
    const res = await clearSmtpPasswordAction();
    expect(res.success).toBe(false);
    expect(storedPass()).toBe(SECRET);
    expect(lastAudit('settings')).toBeUndefined();
  });

  it('sans session : refus', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(null as never);
    expect((await clearSmtpPasswordAction()).success).toBe(false);
    expect(storedPass()).toBe(SECRET);
  });
});

describe('T6 — journal des changements de rôle', () => {
  it("la rétrogradation indique l'ancien et le nouveau rôle", async () => {
    actAs(ADMIN);
    const res = await updateUser('admin2-l8', { name: 'Second admin L8', role: 'user' } as Parameters<typeof updateUser>[1]);
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(lastAudit('user')?.details).toContain('rôle : Administrateur → Opérateur');
  });

  it('la promotion et la désactivation sont tracées', async () => {
    actAs(ADMIN);
    await updateUser('op-l8', { name: 'Opérateur L8', role: 'admin' } as Parameters<typeof updateUser>[1]);
    expect(lastAudit('user')?.details).toContain('rôle : Opérateur → Administrateur');
    const off = await updateUser('op-l8', { name: 'Opérateur L8', role: 'admin', is_active: false } as Parameters<typeof updateUser>[1]);
    expect(off.success, String((off as { error?: string }).error)).toBe(true);
    expect(lastAudit('user')?.details).toContain('compte désactivé');
  });

  it("une mise à jour sans changement de rôle n'annonce aucun changement de rôle", async () => {
    actAs(ADMIN);
    await updateUser('op-l8', { name: 'Opérateur renommé', role: 'user' } as Parameters<typeof updateUser>[1]);
    expect(lastAudit('user')?.details).not.toContain('rôle :');
  });
});

describe('T4 / BD-08 — aucun repli sur le premier administrateur pour l’auteur', () => {
  it('un auteur inconnu localement donne null (l’appelant garde son identifiant réel)', () => {
    expect(resolveValidLocalUserId(db, 'auteur-cloud-inconnu')).toBeNull();
    expect(resolveValidLocalUserId(db, 'op-l8')).toBe('op-l8');
  });
});

describe('M3 — test SMTP : le mot de passe enregistré ne part jamais vers un autre serveur', () => {
  beforeEach(() => {
    vi.mocked(smtpMailer.verifySmtpConnection).mockClear();
    // La configuration enregistrée en base (settings) est la seule source : aucune variable SMTP du poste n'interfère.
    for (const k of ['SMTP_HOST', 'MAIL_HOST', 'SMTP_USER', 'MAIL_USER', 'SMTP_PASS', 'SMTP_PASSWORD', 'MAIL_PASS', 'SMTP_PORT', 'MAIL_PORT']) {
      vi.stubEnv(k, '');
    }
    actAs(ADMIN);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('autre hôte sans mot de passe : refus, aucune connexion tentée', async () => {
    const res = await testSmtpConnectionAction({ smtpHost: 'smtp.autre-serveur.test', smtpPort: 587, smtpUser: 'compte@exemple.test', smtpPass: '' });
    expect(res.success).toBe(false);
    expect(smtpMailer.verifySmtpConnection).not.toHaveBeenCalled();
    expect(JSON.stringify(res)).not.toContain(SECRET);
  });

  it('autre identifiant sans mot de passe : refus, aucune connexion tentée', async () => {
    const res = await testSmtpConnectionAction({ smtpHost: 'smtp.exemple.test', smtpPort: 587, smtpUser: 'autre@exemple.test' });
    expect(res.success).toBe(false);
    expect(smtpMailer.verifySmtpConnection).not.toHaveBeenCalled();
  });

  it('hôte et identifiant enregistrés, mot de passe vide : le mot de passe enregistré est utilisé', async () => {
    const res = await testSmtpConnectionAction({ smtpHost: 'SMTP.exemple.test', smtpPort: 587, smtpUser: 'compte@exemple.test', smtpPass: '' });
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(vi.mocked(smtpMailer.verifySmtpConnection).mock.calls[0]?.[0]).toMatchObject({ host: 'SMTP.exemple.test', pass: SECRET });
  });

  it('autre hôte avec un mot de passe saisi : seul le mot de passe saisi est transmis', async () => {
    const res = await testSmtpConnectionAction({ smtpHost: 'smtp.autre-serveur.test', smtpPort: 587, smtpUser: 'compte@autre.test', smtpPass: 'mot-de-passe-saisi' });
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    const sent = vi.mocked(smtpMailer.verifySmtpConnection).mock.calls[0]?.[0];
    expect(sent).toMatchObject({ host: 'smtp.autre-serveur.test', pass: 'mot-de-passe-saisi' });
    expect(JSON.stringify(sent)).not.toContain(SECRET);
  });

  it("l'opérateur ne peut pas tester la configuration SMTP", async () => {
    actAs(OPERATOR);
    const res = await testSmtpConnectionAction({ smtpHost: 'smtp.exemple.test', smtpUser: 'compte@exemple.test' });
    expect(res.success).toBe(false);
    expect(smtpMailer.verifySmtpConnection).not.toHaveBeenCalled();
  });
});
