/**
 * OUTIL D'AUDIT — Mission 08, lot 1B : Devis (W18 à W22).
 * Attendus : numérotation PRÉFIXE-NNN/CODE/AAAA (lib/api/numbering.ts, ADR-0018) ; devis converti verrouillé (ADR-0032) ;
 * isolation (AGENTS.md) ; suppression logique.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { createQuote, updateQuote, updateQuoteStatus, convertQuoteToInvoice, deleteQuote, getQuoteById } from '@/app/actions/quote.actions';
import { ACTORS, TENANT_A, actAs, count, recordEvidence, seedBaseline } from '../harness/fixtures';
import { CLIENT_A1, CLIENT_B1 } from './_helpers';

const LOT = 'lot-1b-devis';
type QuoteInput = Parameters<typeof createQuote>[0];
const quote = (extra: Partial<QuoteInput> = {}): QuoteInput =>
  ({ ...CLIENT_A1, date: '2026-11-19', validUntil: '2026-12-19', discount: 0, items: [{ description: 'Prestation devis', quantity: 2, unitPrice: 50_000 }], ...extra }) as QuoteInput;

async function created(extra: Partial<QuoteInput> = {}): Promise<{ id: string; number: string }> {
  const r = await createQuote(quote(extra));
  if (!r.success) throw new Error(r.error);
  return r.data;
}

describe('Lot 1B — Devis', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('Q-01 création par un user : numéro DEV-NNN/AU/AAAA, organisation, lignes, trace', async () => {
    await actAs(ACTORS.userA);
    const q = await created();
    const row = db.prepare('SELECT number, status, total, tenant_id, created_by FROM quotes WHERE id = ?').get(q.id) as Record<string, unknown>;
    const lignes = count('SELECT COUNT(*) AS c FROM quote_items WHERE quoteId = ?', q.id);
    const audit = count(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ?`, q.id);
    recordEvidence(LOT, 'Q-01', { row, lignes, audit });
    expect(String(row.number)).toMatch(/^DEV-\d{3}\/AU\/2026$/);
    expect(row).toMatchObject({ tenant_id: TENANT_A, created_by: ACTORS.userA.id });
    expect(lignes).toBe(1);
    expect(audit).toBeGreaterThan(0);
  });

  it('Q-02 données invalides : sans ligne, quantité nulle, prix négatif, client d’une autre organisation', async () => {
    await actAs(ACTORS.userA);
    const avant = count('SELECT COUNT(*) AS c FROM quotes');
    const cas = {
      sansLigne: await createQuote(quote({ items: [] })),
      quantiteNulle: await createQuote(quote({ items: [{ description: 'X', quantity: 0, unitPrice: 1000 }] })),
      prixNegatif: await createQuote(quote({ items: [{ description: 'X', quantity: 1, unitPrice: -1000 }] })),
      clientAutreOrga: await createQuote(quote({ ...CLIENT_B1 })),
    };
    const apres = count('SELECT COUNT(*) AS c FROM quotes');
    recordEvidence(LOT, 'Q-02', { cas: Object.fromEntries(Object.entries(cas).map(([k, v]) => [k, v.success ? 'ACCEPTÉ' : v.error])), avant, apres });
    for (const v of Object.values(cas)) expect(v.success).toBe(false);
    expect(apres).toBe(avant);
  });

  it('Q-03 numérotation séquentielle sans trou ni doublon', async () => {
    await actAs(ACTORS.adminA);
    const nums = [(await created()).number, (await created()).number, (await created()).number];
    const n = nums.map((x) => Number(x.slice(4, 7)));
    recordEvidence(LOT, 'Q-03', { nums });
    expect(n[1]).toBe(n[0] + 1);
    expect(n[2]).toBe(n[1] + 1);
  });

  it('Q-04 changement de statut ; statut inconnu refusé', async () => {
    await actAs(ACTORS.userA);
    const q = await created();
    const envoye = await updateQuoteStatus(q.id, 'ENVOYE');
    const inconnu = await updateQuoteStatus(q.id, 'STATUT_PIRATE');
    const statut = (db.prepare('SELECT status FROM quotes WHERE id = ?').get(q.id) as { status: string }).status;
    recordEvidence(LOT, 'Q-04', { envoye, inconnu, statut });
    expect(envoye.success).toBe(true);
    expect(inconnu.success).toBe(false);
    expect(statut).toBe('ENVOYE');
  });

  it('Q-05 conversion en facture puis verrouillage : ni reconversion, ni modification (ADR-0032)', async () => {
    await actAs(ACTORS.userA);
    const q = await created();
    const conv = await convertQuoteToInvoice(q.id);
    const factures = count('SELECT COUNT(*) AS c FROM invoices WHERE quoteId = ? AND deletedAt IS NULL', q.id);
    const statut = (db.prepare('SELECT status FROM quotes WHERE id = ?').get(q.id) as { status: string }).status;
    const reconv = await convertQuoteToInvoice(q.id);
    const modif = await updateQuote(q.id, quote({ items: [{ description: 'Modifié après conversion', quantity: 1, unitPrice: 1 }] }));
    const suppr = await deleteQuote(q.id);
    const facturesApres = count('SELECT COUNT(*) AS c FROM invoices WHERE quoteId = ? AND deletedAt IS NULL', q.id);
    recordEvidence(LOT, 'Q-05', { conv: conv.success, factures, statut, reconv, modif, suppr, facturesApres });
    expect(conv.success).toBe(true);
    expect(factures).toBe(1);
    expect(statut).toBe('CONVERTI');
    expect(reconv.success).toBe(false);
    expect(modif.success).toBe(false);
    expect(suppr.success).toBe(false);
    expect(facturesApres).toBe(1);
  });

  it('Q-06 conversions simultanées du même devis : une seule facture', async () => {
    await actAs(ACTORS.userA);
    const q = await created();
    const res = await Promise.all([convertQuoteToInvoice(q.id), convertQuoteToInvoice(q.id)]);
    const factures = count('SELECT COUNT(*) AS c FROM invoices WHERE quoteId = ? AND deletedAt IS NULL', q.id);
    recordEvidence(LOT, 'Q-06', { res: res.map((r) => r.success), factures });
    expect(factures).toBe(1);
  });

  it('Q-07 suppression logique d’un devis non converti', async () => {
    await actAs(ACTORS.adminA);
    const q = await created();
    const r = await deleteQuote(q.id);
    const row = db.prepare('SELECT deletedAt FROM quotes WHERE id = ?').get(q.id) as { deletedAt: string | null } | undefined;
    const lu = await getQuoteById(q.id);
    recordEvidence(LOT, 'Q-07', { r, row, lu: lu.success });
    expect(r.success).toBe(true);
    expect(row?.deletedAt).not.toBeNull();
    expect(lu.success).toBe(false);
  });

  it('Q-08 isolation : l’organisation B ne lit, ne modifie, ne convertit ni ne supprime un devis de A', async () => {
    await actAs(ACTORS.adminA);
    const q = await created();
    await actAs(ACTORS.adminB);
    const lu = await getQuoteById(q.id);
    const modif = await updateQuote(q.id, quote());
    const statut = await updateQuoteStatus(q.id, 'REFUSE');
    const conv = await convertQuoteToInvoice(q.id);
    const suppr = await deleteQuote(q.id);
    const row = db.prepare('SELECT status, deletedAt FROM quotes WHERE id = ?').get(q.id);
    recordEvidence(LOT, 'Q-08', { lu: lu.success, modif: modif.success, statut: statut.success, conv: conv.success, suppr: suppr.success, row });
    expect([lu.success, modif.success, statut.success, conv.success, suppr.success]).toEqual([false, false, false, false, false]);
    expect(count('SELECT COUNT(*) AS c FROM invoices WHERE quoteId = ?', q.id)).toBe(0);
  });
});
