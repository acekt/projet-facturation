/**
 * Vérification desktop du 27/12/2026 (ADR-0104) : le Net HT imprimé dans le PDF.
 * Une facture enregistrée avant que la CSS n'entre dans la base taxable (taxBase = HT) imprimait
 * « Net HT 207 900 FCFA » pour un HT de 210 000 FCFA sans remise.
 */
import { describe, it, expect } from 'vitest';
import { computePdfNetHT } from '@/components/pdf-document';

describe('computePdfNetHT', () => {
  it('ancienne facture (taxBase = HT) : Net HT = HT brut, sans retirer la CSS', () => {
    const doc = { number: 'FAC-063', subtotal: 210000, discount: 0, taxBase: 210000, cssAmount: 2100, tvaAmount: 37800, total: 249900 };
    expect(computePdfNetHT(doc as never)).toBe(210000);
  });

  it('facture actuelle (taxBase = HT + CSS) avec remise : Net HT = brut − remise', () => {
    const doc = { number: 'FAC-070', subtotal: 1000000, discount: 50000, taxBase: 959500, cssAmount: 9500, tvaAmount: 172710, total: 1132210 };
    expect(computePdfNetHT(doc as never)).toBe(950000);
  });

  it('avoir (sans remise propre) : Net HT = taxBase − CSS', () => {
    const doc = { number: 'AV-001', subtotal: 1000000, taxBase: 959500, cssAmount: 9500, tvaAmount: 172710, total: 1132210, reason: 'test' };
    expect(computePdfNetHT(doc as never)).toBe(950000);
  });
});
