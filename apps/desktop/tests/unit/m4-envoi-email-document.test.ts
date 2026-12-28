/**
 * M4 (complément de l'ADR-0100) — l'envoi d'un document par e-mail n'est plus un relais libre :
 *  - le document (type + numéro) doit exister dans l'organisation de la session ;
 *  - le seul destinataire accepté est l'adresse enregistrée sur la fiche du client du document ;
 *  - aucune copie (CC) ;
 *  - la pièce jointe doit être un PDF, et son nom est nettoyé ;
 *  - revue M4 : un changement d'adresse e-mail d'un client est journalisé avec l'ancienne et la nouvelle valeur.
 * Base de test en mémoire, session simulée ; l'envoi SMTP est simulé (aucun appel réseau).
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import * as smtpMailer from '@/lib/services/SmtpMailer';
import { sendDocumentEmailInAppAction, type SendDocumentEmailPayload } from '@/app/actions/share.actions';
import { updateClient } from '@/app/actions/client.actions';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));
vi.mock('@/lib/services/SmtpMailer', () => ({
  verifySmtpConnection: vi.fn(),
  sendSmtpMail: vi.fn().mockResolvedValue({ messageId: 'msg-m4' }),
}));

const TENANT = 'tenant-m4';
const OTHER_TENANT = 'tenant-m4-autre';
const ADMIN = { userId: 'admin-m4', name: 'Admin M4', role: 'admin', tenantId: TENANT };
const OPERATOR = { userId: 'op-m4', name: 'Opérateur M4', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);
const CLIENT_EMAIL = 'client.m4@exemple.test';
const PDF = Buffer.from('%PDF-1.4\n% document fictif M4\n').toString('base64');

const payload = (over: Partial<SendDocumentEmailPayload> = {}): SendDocumentEmailPayload => ({
  to: CLIENT_EMAIL,
  subject: 'Votre facture',
  textBody: 'Bonjour, veuillez trouver votre facture.',
  documentNumber: 'FAC-M4-1',
  documentType: 'facture',
  ...over,
});
const sent = () => vi.mocked(smtpMailer.sendSmtpMail).mock.calls;
const shareLogs = () => (db.prepare("SELECT COUNT(*) AS n FROM audit_logs WHERE action = 'SHARE'").get() as { n: number }).n;

beforeEach(() => {
  vi.mocked(smtpMailer.sendSmtpMail).mockClear();
  vi.stubEnv('SMTP_HOST', 'smtp.exemple.test');
  vi.stubEnv('SMTP_USER', 'envoi@exemple.test');
  vi.stubEnv('SMTP_PASS', 'secret-fictif-m4');
  for (const t of ['payments', 'invoice_items', 'invoices', 'quote_items', 'quotes', 'clients', 'audit_logs', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT OR REPLACE INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Société fictive M4', 18, 9.5, 1, 'FAC', 'DEV', 'TST')`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-m4', 'admin_m4', 'hash', 'Admin M4', 'admin@m4.test', 'admin', 1, '${TENANT}'),
    ('op-m4', 'op_m4', 'hash', 'Opérateur M4', 'op@m4.test', 'user', 1, '${TENANT}')`).run();
  db.prepare(`INSERT INTO clients (id, tenant_id, name, email, phone, created_by) VALUES
    ('cli-m4', '${TENANT}', 'Client M4 (fictif)', '${CLIENT_EMAIL}', '+241 000 00 04', 'admin-m4'),
    ('cli-m4-sans-email', '${TENANT}', 'Client sans email (fictif)', NULL, '+241 000 00 05', 'admin-m4'),
    ('cli-m4-autre', '${OTHER_TENANT}', 'Client autre organisation', 'autre@exemple.test', '+241 000 00 06', 'x')`).run();
  const inv = db.prepare(`INSERT INTO invoices (id, tenant_id, number, clientId, clientName, date, dueDate, total, status, created_by, deletedAt)
    VALUES (?, ?, ?, ?, 'Client', '2026-12-05', '2026-12-31', 10000, 'UNPAID', 'admin-m4', ?)`);
  inv.run('inv-m4-1', TENANT, 'FAC-M4-1', 'cli-m4', null);
  inv.run('inv-m4-sans-email', TENANT, 'FAC-M4-2', 'cli-m4-sans-email', null);
  inv.run('inv-m4-supprimee', TENANT, 'FAC-M4-3', 'cli-m4', '2026-12-04T00:00:00.000Z');
  inv.run('inv-m4-autre', OTHER_TENANT, 'FAC-M4-AUTRE', 'cli-m4-autre', null);
  db.prepare(`INSERT INTO quotes (id, tenant_id, number, clientId, clientName, date, validUntil, subtotal, total, status, created_by)
    VALUES ('dev-m4-1', ?, 'DEV-M4-1', 'cli-m4', 'Client', '2026-12-05', '2026-12-31', 10000, 10000, 'EN_ATTENTE', 'admin-m4')`).run(TENANT);
  actAs(ADMIN);
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('M4 — destinataire fixé par le document', () => {
  it("envoi à l'adresse de la fiche client : accepté, sans copie, et journalisé", async () => {
    const res = await sendDocumentEmailInAppAction(payload({ pdfBase64: PDF, pdfFilename: 'Facture_FAC-M4-1.pdf' }));
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(sent()).toHaveLength(1);
    const [, mail] = sent()[0];
    expect(mail).toMatchObject({ to: CLIENT_EMAIL, cc: null });
    expect(mail.attachments?.[0]).toMatchObject({ filename: 'Facture_FAC-M4-1.pdf', contentType: 'application/pdf' });
    expect(shareLogs()).toBe(1);
  });

  it("l'adresse est comparée sans tenir compte de la casse ; c'est l'adresse enregistrée qui est utilisée", async () => {
    const res = await sendDocumentEmailInAppAction(payload({ to: 'CLIENT.M4@Exemple.TEST' }));
    expect(res.success).toBe(true);
    expect(sent()[0][1].to).toBe(CLIENT_EMAIL);
  });

  it('autre adresse : refus, aucun envoi, aucune trace de partage', async () => {
    const res = await sendDocumentEmailInAppAction(payload({ to: 'quelquun@ailleurs.test' }));
    expect(res).toMatchObject({ success: false, code: 'RECIPIENT_NOT_ALLOWED' });
    expect(sent()).toHaveLength(0);
    expect(shareLogs()).toBe(0);
  });

  it('copie (CC) : refus, aucun envoi', async () => {
    const res = await sendDocumentEmailInAppAction(payload({ cc: 'copie@ailleurs.test' }));
    expect(res).toMatchObject({ success: false, code: 'CC_NOT_ALLOWED' });
    expect(sent()).toHaveLength(0);
  });

  it("client sans adresse e-mail : refus avec un message qui invite à compléter la fiche", async () => {
    const res = await sendDocumentEmailInAppAction(payload({ documentNumber: 'FAC-M4-2' }));
    expect(res).toMatchObject({ success: false, code: 'CLIENT_EMAIL_MISSING' });
    expect(sent()).toHaveLength(0);
  });
});

describe('M4 — document vérifié en base', () => {
  it('un brouillon est refusé par le serveur, facture comme devis (ADR-0106)', async () => {
    db.prepare("UPDATE invoices SET status = 'BROUILLON' WHERE id = 'inv-m4-1'").run();
    db.prepare("UPDATE quotes SET status = 'BROUILLON' WHERE id = 'dev-m4-1'").run();
    expect(await sendDocumentEmailInAppAction(payload())).toMatchObject({ success: false, code: 'DOCUMENT_IS_DRAFT' });
    expect(await sendDocumentEmailInAppAction(payload({ documentType: 'devis', documentNumber: 'DEV-M4-1' }))).toMatchObject({ success: false, code: 'DOCUMENT_IS_DRAFT' });
    expect(sent()).toHaveLength(0);
  });

  it.each([
    ['numéro inconnu', { documentNumber: 'FAC-INCONNUE' }],
    ['document supprimé', { documentNumber: 'FAC-M4-3' }],
    ["document d'une autre organisation", { documentNumber: 'FAC-M4-AUTRE', to: 'autre@exemple.test' }],
    ['type de document inconnu', { documentType: 'bon_de_livraison' }],
    ['numéro de devis présenté comme facture', { documentNumber: 'DEV-M4-1' }],
  ])('%s : refus, aucun envoi', async (_label, over) => {
    const res = await sendDocumentEmailInAppAction(payload(over as Partial<SendDocumentEmailPayload>));
    expect(res).toMatchObject({ success: false, code: 'DOCUMENT_NOT_FOUND' });
    expect(sent()).toHaveLength(0);
  });

  it('devis existant, envoyé avec son type : accepté', async () => {
    const res = await sendDocumentEmailInAppAction(payload({ documentNumber: 'DEV-M4-1', documentType: 'devis' }));
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
  });

  it("l'opérateur envoie un document de l'organisation (comportement d'équipe conservé)", async () => {
    actAs(OPERATOR);
    const res = await sendDocumentEmailInAppAction(payload());
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
  });
});

describe('M4 — pièce jointe', () => {
  it("pièce jointe qui n'est pas un PDF : refus, aucun envoi", async () => {
    const res = await sendDocumentEmailInAppAction(payload({ pdfBase64: Buffer.from('MZ fichier exécutable').toString('base64') }));
    expect(res).toMatchObject({ success: false, code: 'ATTACHMENT_NOT_PDF' });
    expect(sent()).toHaveLength(0);
  });

  it('nom de fichier : chemin retiré, extension .pdf imposée', async () => {
    const res = await sendDocumentEmailInAppAction(payload({ pdfBase64: PDF, pdfFilename: '..\\..\\Windows\\programme.exe' }));
    expect(res.success).toBe(true);
    expect(sent()[0][1].attachments?.[0].filename).toBe('programme.exe.pdf');
  });
});

describe('Revue M4 — changement d’adresse e-mail d’un client tracé', () => {
  const fiche = (email: string | null) => ({ name: 'Client M4 (fictif)', email, phone: '+241 000 00 04' }) as Parameters<typeof updateClient>[1];
  const lastClientLog = () =>
    (db.prepare("SELECT details, userId FROM audit_logs WHERE entityType = 'client' ORDER BY rowid DESC LIMIT 1").get() as { details: string; userId: string } | undefined);

  it("l'ancienne et la nouvelle adresse figurent au journal, avec l'auteur du changement", async () => {
    actAs(OPERATOR);
    const res = await updateClient('cli-m4', fiche('nouvelle.adresse@exemple.test'));
    expect(res.success, String((res as { error?: string }).error)).toBe(true);
    expect(lastClientLog()).toMatchObject({ userId: 'op-m4' });
    expect(lastClientLog()?.details).toContain(`e-mail : ${CLIENT_EMAIL} → nouvelle.adresse@exemple.test`);
  });

  it('adresse effacée : le journal indique la valeur vide', async () => {
    const res = await updateClient('cli-m4', fiche(null));
    expect(res.success).toBe(true);
    expect(lastClientLog()?.details).toContain(`e-mail : ${CLIENT_EMAIL} → (vide)`);
  });

  it("adresse inchangée (casse comprise) : aucune mention d'adresse au journal", async () => {
    const res = await updateClient('cli-m4', fiche(CLIENT_EMAIL.toUpperCase()));
    expect(res.success).toBe(true);
    expect(lastClientLog()?.details).not.toContain('email :');
  });
});
