/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : module Stock (W32 ; W33 pour les seuls types automatiques).
 * Attendus : isolation (AGENTS.md) ; stock jamais négatif ; mouvements cohérents (stock avant/après) ;
 * ajustements manuels réservés à l'admin (code et UI) ; les types « déduction facture » et « réintégration avoir »
 * sont des effets de documents, ils ne devraient pas pouvoir être saisis seuls (risque R04 de l'inventaire) ;
 * journal d'audit des opérations métier (ADR-0031 à 0033, 0063 ; risque R12).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { createService, deleteService } from '@/app/actions/service.actions';
import { getStockCatalog, getStockMovements, getLowStockAlerts, recordStockMovement } from '@/app/actions/stock.actions';
import { ACTORS, actAs, count, recordEvidence, seedBaseline } from '../harness/fixtures';

const LOT = 'lot-1a-stock';
type Movement = Parameters<typeof recordStockMovement>[0];
const stockOf = (id: string) => (db.prepare('SELECT stockQuantity FROM services WHERE id = ?').get(id) as { stockQuantity: number }).stockQuantity;
const movementsOf = (id: string) => count('SELECT COUNT(*) AS c FROM stock_movements WHERE serviceId = ?', id);

async function trackedService(name: string, stock: number, min = 5, actor = ACTORS.adminA): Promise<string> {
  await actAs(actor);
  const r = await createService({ name, category: 'Marchandises', unitPrice: 1000, trackStock: 1, stockQuantity: stock, minStockAlert: min } as Parameters<typeof createService>[0]);
  if (!r.success) throw new Error(r.error);
  return r.data.id;
}

describe('Lot 1A — Stock', () => {
  let a1 = '';
  let b1 = '';

  beforeAll(async () => {
    await seedBaseline();
    a1 = await trackedService('Article A1 (fictif)', 10);
    b1 = await trackedService('Article B1 (fictif)', 40, 5, ACTORS.adminB);
  });

  it('K-01 entrée puis sortie par un admin : stock et historique cohérents', async () => {
    await actAs(ACTORS.adminA);
    const entree = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 5, notes: 'Réception' });
    const sortie = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_OUT', quantity: 3, notes: 'Casse' });
    const last = db.prepare(`SELECT type, quantity, previousStock, newStock, tenant_id, created_by FROM stock_movements WHERE serviceId = ? ORDER BY rowid DESC LIMIT 1`).get(a1);
    recordEvidence(LOT, 'K-01', { entree: entree.success, sortie: sortie.success, stock: stockOf(a1), last });
    expect(entree.success && sortie.success).toBe(true);
    expect(stockOf(a1)).toBe(12);
    expect(last).toMatchObject({ type: 'INVENTORY_OUT', quantity: 3, previousStock: 15, newStock: 12, created_by: ACTORS.adminA.id });
  });

  it('K-02 sortie supérieure au stock, quantité nulle ou négative : refus, rien n’est écrit', async () => {
    await actAs(ACTORS.adminA);
    const avant = { stock: stockOf(a1), mvts: movementsOf(a1) };
    const trop = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_OUT', quantity: 999 });
    const nulle = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 0 });
    const negative = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: -4 });
    recordEvidence(LOT, 'K-02', { trop: trop.success ? 'ACCEPTÉ' : trop.error, nulle: nulle.success, negative: negative.success, avant, apres: { stock: stockOf(a1), mvts: movementsOf(a1) } });
    expect([trop.success, nulle.success, negative.success]).toEqual([false, false, false]);
    expect(stockOf(a1)).toBe(avant.stock);
    expect(movementsOf(a1)).toBe(avant.mvts);
  });

  it('K-03 constat : quantité décimale', async () => {
    await actAs(ACTORS.adminA);
    const avant = stockOf(a1);
    const r = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 2.6 });
    recordEvidence(LOT, 'K-03', { success: r.success, avant, apres: stockOf(a1) });
    expect(typeof r.success).toBe('boolean');
  });

  // Règle modifiée le 2026-11-20 (décision de l'utilisateur, ADR-0090 amendement 1) : l'opérateur gère
  // les entrées et sorties manuelles ; l'exigence devient la traçabilité de l'auteur.
  it('K-04 un user fait une entrée et une sortie manuelles, tracées à son nom', async () => {
    await actAs(ACTORS.userA);
    const avant = stockOf(a1);
    const entree = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 1 });
    const sortie = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_OUT', quantity: 1 });
    const auteurs = db.prepare(`SELECT created_by FROM stock_movements WHERE serviceId = ? ORDER BY rowid DESC LIMIT 2`).all(a1) as Array<{ created_by: string }>;
    recordEvidence(LOT, 'K-04', { entree, sortie, auteurs, avant, apres: stockOf(a1) });
    expect(entree.success).toBe(true);
    expect(sortie.success).toBe(true);
    expect(stockOf(a1)).toBe(avant);
    expect(auteurs.every((a) => a.created_by === ACTORS.userA.id)).toBe(true);
  });

  it('K-05 (R04) un user ne peut pas saisir seul une « déduction facture » ni une « réintégration avoir »', async () => {
    await actAs(ACTORS.userA);
    const avant = stockOf(a1);
    // Appel direct de l'action serveur avec des types documentaires (attaque simulée) : le type est forcé.
    const deduction = await recordStockMovement({ serviceId: a1, type: 'INVOICE_DEDUCTION', quantity: 2, referenceDoc: 'FACTURE-INEXISTANTE' } as unknown as Movement);
    const restock = await recordStockMovement({ serviceId: a1, type: 'CREDIT_NOTE_RESTOCK', quantity: 50, referenceDoc: 'AVOIR-INEXISTANT' } as unknown as Movement);
    recordEvidence(LOT, 'K-05', { deduction: deduction.success, restock: restock.success, avant, apres: stockOf(a1) });
    expect(deduction.success).toBe(false);
    expect(restock.success).toBe(false);
    expect(stockOf(a1)).toBe(avant);
  });

  it('K-06 type de mouvement inconnu : refusé', async () => {
    await actAs(ACTORS.adminA);
    const avant = { stock: stockOf(a1), mvts: movementsOf(a1) };
    const r = await recordStockMovement({ serviceId: a1, type: 'TYPE_INCONNU', quantity: 3 } as unknown as Movement);
    recordEvidence(LOT, 'K-06', { success: r.success, avant, apres: { stock: stockOf(a1), mvts: movementsOf(a1) } });
    expect(r.success).toBe(false);
    expect(movementsOf(a1)).toBe(avant.mvts);
  });

  it('K-07 isolation : mouvement, historique et alertes sur l’article d’une autre organisation impossibles', async () => {
    await actAs(ACTORS.adminA);
    const mvt = await recordStockMovement({ serviceId: b1, type: 'INVENTORY_OUT', quantity: 40 });
    const hist = await getStockMovements(b1);
    const catalogue = await getStockCatalog();
    const alertes = await getLowStockAlerts();
    const voitB = (x: { success: boolean; data?: unknown }) => JSON.stringify(x.data ?? '').includes(b1);
    recordEvidence(LOT, 'K-07', { mvt, histNonVide: hist.success && (hist.data as unknown[]).length > 0, catalogueVoitB: voitB(catalogue), alertesVoientB: voitB(alertes), stockB: stockOf(b1) });
    expect(mvt.success).toBe(false);
    expect(hist.success && (hist.data as unknown[]).length > 0).toBe(false);
    expect(voitB(catalogue)).toBe(false);
    expect(voitB(alertes)).toBe(false);
    expect(stockOf(b1)).toBe(40);
  });

  it('K-08 mouvement sur un article supprimé ou non suivi : refusé', async () => {
    const supprime = await trackedService('Article K08 supprimé (fictif)', 10);
    await deleteService(supprime);
    await actAs(ACTORS.adminA);
    const surSupprime = await recordStockMovement({ serviceId: supprime, type: 'INVENTORY_IN', quantity: 1 });
    const nonSuivi = await createService({ name: 'Prestation K08 non suivie', category: 'Prestation de services', unitPrice: 1000 } as Parameters<typeof createService>[0]);
    const surNonSuivi = nonSuivi.success ? await recordStockMovement({ serviceId: nonSuivi.data.id, type: 'INVENTORY_IN', quantity: 1 }) : nonSuivi;
    recordEvidence(LOT, 'K-08', { surSupprime: surSupprime.success, stockSupprime: stockOf(supprime), surNonSuivi });
    expect(surSupprime.success).toBe(false);
    expect(surNonSuivi.success).toBe(false);
  });

  it('K-09 alertes de stock bas : l’article sous son seuil apparaît', async () => {
    const bas = await trackedService('Article K09 bas (fictif)', 2, 5);
    await actAs(ACTORS.userA);
    const alertes = await getLowStockAlerts();
    recordEvidence(LOT, 'K-09', { success: alertes.success, contientBas: JSON.stringify(alertes.data ?? '').includes(bas) });
    expect(JSON.stringify(alertes.data ?? '')).toContain(bas);
  });

  it('K-10 sorties simultanées : le stock ne devient jamais négatif', async () => {
    const id = await trackedService('Article K10 (fictif)', 10);
    await actAs(ACTORS.adminA);
    const res = await Promise.all([1, 2].map(() => recordStockMovement({ serviceId: id, type: 'INVENTORY_OUT', quantity: 7 })));
    recordEvidence(LOT, 'K-10', { resultats: res.map((r) => r.success), stock: stockOf(id) });
    expect(res.filter((r) => r.success)).toHaveLength(1);
    expect(stockOf(id)).toBe(3);
  });

  it('K-11 (R12) un mouvement manuel est tracé dans le journal d’audit', async () => {
    await actAs(ACTORS.adminA);
    const avant = count('SELECT COUNT(*) AS c FROM audit_logs');
    const r = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 1, notes: 'Audit 08 K-11' });
    const apres = count('SELECT COUNT(*) AS c FROM audit_logs');
    recordEvidence(LOT, 'K-11', { success: r.success, auditAvant: avant, auditApres: apres });
    expect(r.success).toBe(true);
    expect(apres).toBeGreaterThan(avant);
  });

  it('K-12 session anonyme : refus', async () => {
    await actAs(null);
    const r = await recordStockMovement({ serviceId: a1, type: 'INVENTORY_IN', quantity: 1 });
    const cat = await getStockCatalog();
    recordEvidence(LOT, 'K-12', { r, cat: cat.success });
    expect(r.success).toBe(false);
    expect(cat.success).toBe(false);
  });
});
