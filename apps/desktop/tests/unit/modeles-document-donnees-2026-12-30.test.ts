// @vitest-environment node
/**
 * Modèle et couleur de la feuille A4 (ADR-0110) : la base, l'installation et les paramètres les gardent.
 */
import Database from 'better-sqlite3';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as authApi from '@/lib/api/auth';
import db from '@/lib/db';
import { ALL_MIGRATIONS, runMigrations } from '@/lib/db/migrations';
import { migration0016 } from '@/lib/db/migrations/0016_document_model';
import { SetupService } from '@/lib/services/SetupService';
import { getSettings, updateSettings } from '@/app/actions/settings.actions';
import { previewDocumentNumbers } from '@/components/features/settings/NumberingPreview';
import type { CreditNote, Quote } from '@/lib/store';
import { buildSampleDocument, buildSampleInvoice } from '@/lib/utils/sample-document';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-modeles';
const actAs = (role: 'admin' | 'user') => vi.mocked(authApi.getSession).mockResolvedValue({ userId: `${role}-mod`, name: 'Awa Démo', role, tenantId: TENANT } as never);
const look = (database: Database.Database = db as never) => database.prepare('SELECT documentModel, documentColor FROM settings WHERE id = 1').get();
const BASE = { companyName: 'Atelier fictif', legalForm: 'SARL', tvaRate: 18, tpsRate: 9.5, cssRate: 1, invoicePrefix: 'FAC', quotePrefix: 'DEV', companyCode: 'TST', sessionTimeout: 60 };
type Payload = Parameters<typeof updateSettings>[0];

describe('Mise à jour d’un poste déjà installé', () => {
  it('ajoute les deux choix, vides, sans toucher au reste ; la rejouer ne change rien', () => {
    const old = new Database(':memory:');
    runMigrations(old);
    old.exec('ALTER TABLE settings DROP COLUMN documentModel; ALTER TABLE settings DROP COLUMN documentColor;');
    old.pragma('user_version = 15');
    old.prepare("INSERT INTO settings (id, companyName, phone, tvaRate, tpsRate, cssRate) VALUES (1, 'Société ancienne', '+241 01', 18, 9.5, 1)").run();

    expect(runMigrations(old).appliedCount).toBe(ALL_MIGRATIONS.filter((migration) => migration.version > 15).length);
    expect(look(old)).toEqual({ documentModel: null, documentColor: null });
    expect(old.prepare('SELECT companyName, phone FROM settings').get()).toEqual({ companyName: 'Société ancienne', phone: '+241 01' });
    expect(() => migration0016.up(old)).not.toThrow();
    old.close();
  });
});

describe('Installation', () => {
  const install = (choice: { documentModel?: string | null; documentColor?: string | null }) => {
    db.prepare('DELETE FROM users').run();
    db.prepare('DELETE FROM settings').run();
    SetupService.initializeApp(
      { companyName: 'Atelier neuf', name: 'Awa Démo', email: 'awa@atelier.invalid', username: 'awa.demo', tvaRate: 18, cssRate: 1, tpsRate: 0, ...choice },
      '$2a$10$abcdefghijklmnopqrstuuJ9i9i9i9i9i9i9i9i9i9i9i9i9i9i9i'
    );
    return look();
  };
  it('garde le modèle et la couleur choisis, et rien quand rien n’a été choisi', () => {
    expect(install({ documentModel: 'elegant', documentColor: '#7c1f3f' })).toEqual({ documentModel: 'elegant', documentColor: '#7c1f3f' });
    expect(install({ documentModel: null, documentColor: null })).toEqual({ documentModel: null, documentColor: null });
    expect(install({})).toEqual({ documentModel: null, documentColor: null });
  });
});

describe('Paramètres', () => {
  beforeEach(() => {
    db.prepare('DELETE FROM settings').run();
    db.prepare("INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode) VALUES (1, 'Atelier fictif', 18, 9.5, 1, 'FAC', 'DEV', 'TST')").run();
    db.prepare(`INSERT OR REPLACE INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
      ('admin-mod', 'admin_mod', 'x', 'Awa Démo', 'admin@mod.invalid', 'admin', 1, '${TENANT}'), ('user-mod', 'user_mod', 'x', 'Noé Démo', 'user@mod.invalid', 'user', 1, '${TENANT}')`).run();
  });

  it('l’administrateur enregistre un modèle, l’opérateur le lit sans pouvoir le changer', async () => {
    actAs('admin');
    const saved = await updateSettings({ ...BASE, documentModel: 'bandeau', documentColor: '#0f5c4d' } as Payload);
    expect(saved).toMatchObject({ success: true, data: { documentModel: 'bandeau', documentColor: '#0f5c4d' } });

    actAs('user');
    expect(await getSettings()).toMatchObject({ success: true, data: { documentModel: 'bandeau', documentColor: '#0f5c4d' } });
    expect((await updateSettings({ ...BASE, documentModel: 'epure' } as Payload)).success).toBe(false);
    expect(look()).toEqual({ documentModel: 'bandeau', documentColor: '#0f5c4d' });
  });

  it('un modèle reçu d’une version plus récente n’empêche pas d’enregistrer le reste ; un texte quelconque est refusé', async () => {
    actAs('admin');
    expect((await updateSettings({ ...BASE, documentModel: 'modele-2028', documentColor: 'auto' } as Payload)).success).toBe(true);
    for (const documentModel of ['<b>gras</b>', 'x'.repeat(41), 'deux mots', '']) {
      expect((await updateSettings({ ...BASE, documentModel } as Payload)).success, documentModel).toBe(false);
    }
    expect(look()).toEqual({ documentModel: 'modele-2028', documentColor: 'auto' });
  });
});

describe('Documents d’exemple', () => {
  const settings = { tpsRate: 0, cssRate: 1, tvaRate: 18, mentionsLegales: 'Conditions de règlement : À 60 jours', invoicePrefix: 'FAC', quotePrefix: 'DV-', companyCode: 'ads' } as never;
  const numbers = previewDocumentNumbers(settings, { invoice: 'FAC-152/ADS/2026', quote: 'DEV-088/ADS/2026', creditNote: 'AVR-013/ADS/2026' });

  it('portent les prochains numéros, avec les réglages affichés', () => {
    expect(numbers).toEqual({ facture: 'FAC-152/ADS/2026', devis: 'DV-088/ADS/2026', avoir: 'AVR-013/ADS/2026' });
  });
  it('le devis reprend la facture, l’avoir corrige une de ses lignes', () => {
    const invoice = buildSampleDocument('facture', settings, numbers, '2026-12-30');
    expect(invoice).toEqual(buildSampleInvoice(settings, numbers.facture, '2026-12-30'));
    expect(invoice).toMatchObject({ dueDate: '2027-02-28', total: 661_449 });

    const quote = buildSampleDocument('devis', settings, numbers, '2026-12-30') as Quote;
    expect(quote).toMatchObject({ number: 'DV-088/ADS/2026', validUntil: '2027-01-29', total: invoice.total });
    expect(quote).not.toHaveProperty('dueDate');

    const credit = buildSampleDocument('avoir', settings, numbers, '2026-12-30') as CreditNote & { invoiceNumber: string };
    expect(credit).toMatchObject({ number: 'AVR-013/ADS/2026', invoiceNumber: numbers.facture, subtotal: 45_000 });
    expect(credit.items).toHaveLength(1);
    expect(invoice.items.some((line) => line.description === credit.items[0].description && line.quantity > credit.items[0].quantity)).toBe(true);
  });
});
