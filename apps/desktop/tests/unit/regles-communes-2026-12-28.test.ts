// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AUDIT_ACTION_FILTERS, matchesAuditAction } from '@/lib/utils/audit-view';
import { applyListedBank, completeAccountNumber, companyIdentifierErrors, deriveCompanyCode, isValidGabonNif, isValidGabonRccm, isValidIban, sanitizeNumberingCode } from '@/lib/utils/company-identifiers';
import { isValidEmail, isValidPhone } from '@/lib/utils/contact';
import { buildSafeCsvContent } from '@/lib/utils';
import { buildExportDataset, toCsvTable, type ExportSources } from '@/lib/utils/export-dataset';
import { checkPassword, generateTemporaryPassword, isPasswordAccepted } from '@/lib/utils/password';
import { formatStockQuantity, getStockItemName, getStockLevel, getStockValue } from '@/lib/utils/stock-item';
import { compareText, matchesPhone, matchesSearch } from '@/lib/utils/text';
import { detectTaxRegime, GABONESE_BANKS } from '@/lib/constants/company';
import { hasUnsavedChanges, registerNavigationGuard, requestNavigation, resetNavigationGuard } from '@/lib/navigation-guard';
import { ledgerEntryCreateSchema } from '@/lib/validations';

/** Règles communes aux formulaires, aux listes et aux exports (ADR-0106). */

describe('Identifiants de l’entreprise', () => {
  it('accepte les espaces, le vide, et refuse les valeurs de remplissage', () => {
    expect(isValidGabonRccm('RG LBV 2012 B 12345')).toBe(true);
    expect(isValidGabonNif('  ')).toBe(true);
    expect(isValidIban('GA21 4000 1000 0123 4567 8901 234')).toBe(true);
    for (const bad of ['TODO', '00000000', '12345678']) expect(isValidGabonNif(bad)).toBe(false);
    expect(isValidIban('4000 1000')).toBe(false);
  });

  it('ne bloque pas sur une ancienne valeur laissée telle quelle', () => {
    const stored = { nif: 'TODO', rccm: '', iban: '' };
    expect(companyIdentifierErrors({ nif: 'TODO', rccm: '', iban: '' }, stored)).toEqual({});
    expect(Object.keys(companyIdentifierErrors({ nif: 'TEST', rccm: '', iban: '' }, stored))).toEqual(['nif']);
    expect(Object.keys(companyIdentifierErrors({ nif: 'TODO' }))).toEqual(['nif']);
  });

  it('propose un code court et imprimable', () => {
    expect(deriveCompanyCode('Société Générale du Gabon SARL')).toBe('SGG');
    expect(deriveCompanyCode('Électro')).toBe('ELE');
    expect(deriveCompanyCode('  ')).toBe('');
    expect(sanitizeNumberingCode('G/M 2é')).toBe('GM2E');
  });

  it('changer de banque change son code, jamais un numéro de compte saisi', () => {
    const typed = applyListedBank({ accountNumber: '12345 67890', swiftCode: 'XXX' }, 'Banque inconnue');
    expect(typed).toEqual({ bankName: 'Banque inconnue', swiftCode: 'XXX', accountNumber: '12345 67890' });
  });

  it('le code banque prérempli seul n’est pas un numéro de compte', () => {
    const { accountNumber } = applyListedBank({}, GABONESE_BANKS[0].name);
    expect(accountNumber).toBe(GABONESE_BANKS[0].ribPrefix);
    expect(completeAccountNumber(accountNumber)).toBeNull();
    expect(completeAccountNumber(` ${accountNumber} 00012 `)).toBe(`${accountNumber} 00012`);
  });

  it('déduit le régime des taux enregistrés', () => {
    const regimes = [{ tvaRate: 18, cssRate: 1, tpsRate: 0 }, { tvaRate: 0, cssRate: 0, tpsRate: 9.5 }, { tvaRate: 0, cssRate: 0, tpsRate: 0 }].map((r) => detectTaxRegime(r as never));
    expect(new Set(regimes).size).toBe(3);
  });
});

describe('Coordonnées et recherche', () => {
  it('contrôle téléphone et e-mail', () => {
    expect(isValidPhone('+241 077 12 34 56')).toBe(true);
    expect(isValidPhone('( ) -- ..')).toBe(false);
    expect(isValidEmail(' a@b.ga ')).toBe(true);
    expect(isValidEmail('a@b')).toBe(false);
  });

  it('cherche sans accents et classe les nombres naturellement', () => {
    expect(matchesSearch('detecteur', 'Vente de Détecteur')).toBe(true);
    expect(matchesSearch('  ', null)).toBe(true);
    expect(['Client 10', 'client 2', 'Écran', 'École'].sort(compareText)).toEqual(['client 2', 'Client 10', 'École', 'Écran']);
    expect(matchesPhone('074000000', '+241 074 00 00 00')).toBe(true);
    expect(matchesPhone('FAC-074', '074 00 00 00')).toBe(false);
  });
});

describe('Mots de passe', () => {
  it('le mot de passe proposé respecte toujours les règles affichées', () => {
    for (let i = 0; i < 200; i++) expect(isPasswordAccepted(generateTemporaryPassword())).toBe(true);
    expect(checkPassword('abcdefgh')).toEqual({ length: true, lower: true, upper: false, digit: false });
  });
});

describe('Articles en stock', () => {
  it('même niveau, même nom et même valeur sur toutes les pages', () => {
    expect(getStockItemName({ name: 'Vente de détecteur' })).toBe('Détecteur');
    expect(getStockItemName({ name: 'Vente de détecteur', stockItemName: ' Capteur ' })).toBe('Capteur');
    expect(getStockLevel({ stockQuantity: 5, minStockAlert: 5 })).toBe('low_stock');
    expect(getStockLevel({ stockQuantity: 0, minStockAlert: 0 })).toBe('out_of_stock');
    expect(getStockValue({ stockQuantity: -3, unitPrice: 1000 })).toBe(0);
    expect(formatStockQuantity(1, null)).toBe('1 unité');
    expect(formatStockQuantity(12, 'Unité')).toBe('12 unités');
    expect(formatStockQuantity(3, 'Lot')).toBe('3 Lot');
  });
});

describe('Journal d’audit : filtre des actions', () => {
  it.each([
    ['LOGIN_SUCCESS', 'LOGIN'], ['USER_LOGOUT', 'LOGIN'], ['STOCK_IN', 'CREATE'], ['STOCK_OUT', 'UPDATE'],
    ['QUOTE_CONVERT', 'UPDATE'], ['DELETE', 'DELETE'], ['SHARE', 'SHARE'], ['RESTORE_BACKUP', 'BACKUP'],
  ])('%s est rangée dans %s, et dans aucun autre filtre', (code, expected) => {
    const matching = AUDIT_ACTION_FILTERS.map((f) => f.value).filter((v) => v !== 'ALL' && matchesAuditAction(code, v));
    expect(matching).toEqual([expected]);
    expect(matchesAuditAction(code, 'ALL')).toBe(true);
  });
});

describe('Écriture du livre des comptes', () => {
  const entry = { date: '2026-12-28', type: 'OUT', category: 'Loyer', description: 'Loyer', amount: 1000, paymentMethod: 'Espèces' };
  it.each([
    ['date inexistante', { date: '2026-02-31' }], ['montant nul', { amount: 0 }], ['montant négatif', { amount: -5 }],
    ['centimes', { amount: 10.5 }], ['libellé vide', { description: '   ' }],
  ])('refuse : %s', (_label, over) => expect(ledgerEntryCreateSchema.safeParse({ ...entry, ...over }).success).toBe(false));
  it('accepte une écriture correcte', () => expect(ledgerEntryCreateSchema.safeParse(entry).success).toBe(true));
});

describe('Export : Excel et CSV ont le même contenu', () => {
  const doc = (over: object) => ({ clientId: 'c1', clientName: 'Client test', date: '2026-12-10', dueDate: '2027-01-10', items: [], payments: [], subtotal: 100, discount: 0, taxBase: 100, cssAmount: 0, tpsAmount: 0, tvaAmount: 0, total: 100, status: 'UNPAID', ...over });
  const sources = {
    invoices: [
      doc({ id: 'a', number: 'FAC-001/GM/2026-E8EA' }),
      doc({ id: 'b', number: 'FAC-002/GM/2026', total: 1000, status: 'DRAFT' }),
      doc({ id: 'c', number: 'FAC-003/GM/2026', total: 5000, status: 'CANCELLED' }),
      doc({ id: 'd', number: 'FAC-004/GM/2025', total: 7000, date: '2025-12-31' }),
      doc({ id: 'e', number: 'FAC-005/GM/2026', total: 9000, deletedAt: '2026-12-11' }),
    ],
    creditNotes: [{ id: 'n', number: 'AVR-001/GM/2026', invoiceId: 'a', clientId: 'c1', clientName: 'Client test', date: '2026-12-11', status: 'applied', reason: 'Remise', subtotal: 40, total: 40 }],
    clients: [{ id: 'c1', name: 'Client test' }],
    quotes: [], services: [], stock: [],
    ledger: [
      { id: '2', date: '2026-12-11', type: 'OUT', category: 'Loyer', description: 'Loyer', amount: 300, paymentMethod: 'Espèces' },
      { id: '1', date: '2026-12-10', type: 'IN', category: 'Vente', description: 'Vente', amount: 1000, paymentMethod: 'Espèces' },
    ],
    audit: [{ action: 'LOGIN_SUCCESS', entityType: 'user', details: 'x', createdAt: '2026-12-10 23:30:00' }],
  } as unknown as ExportSources;
  const year = { start: '2026-01-01', end: '2026-12-31' };

  it('factures : bornes comprises, total sans brouillon ni annulée, reste net des avoirs', () => {
    const data = buildExportDataset('invoices', sources, { status: 'all', bounds: year });
    expect(data.rows.map((r) => r.number).sort()).toEqual(['FAC-001/GM/2026', 'FAC-002/GM/2026', 'FAC-003/GM/2026']);
    expect(data.total).toEqual({ label: 'Total (hors brouillons et annulées) TTC', amount: 100 });
    expect(data.totalsRow).toMatchObject({ total: 100, credited: 40, remaining: 60 });
  });

  it('CSV : mêmes colonnes, dates françaises, montants bruts', () => {
    const data = buildExportDataset('invoices', sources, { status: 'draft', bounds: null });
    const csv = toCsvTable(data);
    expect(csv.headers).toHaveLength(data.columns.length);
    expect(csv.rows).toHaveLength(data.rows.length + 1);
    expect(csv.rows[0]).toContain('10/12/2026');
    expect(csv.rows[0]).toContain(1000);
    // Excel en français attend une virgule ; un texte garde son point.
    expect(buildSafeCsvContent(['Quantité'], [[2.5], ['1.0.0'], [-1000]]).split('\r\n').slice(2)).toEqual(['"2,5"', '"1.0.0"', '"-1000"']);
  });

  it('clients : mêmes soldes que la page Clients', () => {
    expect(buildExportDataset('clients', sources, { status: 'all', bounds: null }).rows[0]).toMatchObject({ invoiceCount: 2, invoiced: 7060, remaining: 7060 });
  });

  it('livre : du plus ancien au plus récent, solde cumulé', () => {
    const data = buildExportDataset('ledger', sources, { status: 'ALL', bounds: null });
    expect(data.rows.map((r) => r.balance)).toEqual([1000, 700]);
    expect(data.totalsRow).toMatchObject({ income: 1000, expense: 300, balance: 700 });
  });

  it('journal : une action de 23 h 30 en temps universel est du lendemain au Gabon', () => {
    const at = (iso: string) => buildExportDataset('audit', sources, { status: 'LOGIN', bounds: { start: iso, end: iso } }).rows.length;
    expect([at('2026-12-10'), at('2026-12-11')]).toEqual([0, 1]);
  });
});

describe('Garde de navigation', () => {
  afterEach(resetNavigationGuard);
  it('laisse passer sans saisie, demande sinon, et se retire proprement', () => {
    const go = vi.fn();
    requestNavigation(go);
    expect(go).toHaveBeenCalledTimes(1);
    const ask = vi.fn();
    const release = registerNavigationGuard({ ask });
    requestNavigation(go);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(go).toHaveBeenCalledTimes(1);
    // Une ancienne garde retirée tard ne doit pas enlever celle du formulaire suivant.
    const other = registerNavigationGuard({ ask: vi.fn() });
    release();
    expect(hasUnsavedChanges()).toBe(true);
    other();
    expect(hasUnsavedChanges()).toBe(false);
  });
});
