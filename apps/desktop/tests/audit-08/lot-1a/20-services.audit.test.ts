/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : module Services et catalogue (W15, W16).
 * Attendus : isolation et suppression logique (AGENTS.md) ; prix entier positif ou nul en XAF (ADR-0029, ADR-0040) ;
 * invariant de stock non négatif (le dépôt refuse toute sortie supérieure au stock) ; traçabilité des
 * mouvements de stock (historique `stock_movements`).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { getServices, getServiceById, createService, updateService, deleteService } from '@/app/actions/service.actions';
import { getStockMovements } from '@/app/actions/stock.actions';
import { getInvoiceById } from '@/app/actions/invoice.actions';
import { ACTORS, TENANT_A, TENANT_B, actAs, count, insertInvoiceFixture, recordEvidence, seedBaseline } from '../harness/fixtures';

const LOT = 'lot-1a-services';
type ServiceInput = Parameters<typeof createService>[0];
const svc = (name: string, extra: Partial<ServiceInput> = {}): ServiceInput =>
  ({ name, category: 'Prestation de services', unitPrice: 25000, ...extra }) as ServiceInput;

async function created(input: ServiceInput): Promise<string> {
  const r = await createService(input);
  if (!r.success) throw new Error(`createService a échoué : ${r.error}`);
  return r.data.id;
}

describe('Lot 1A — Services', () => {
  let serviceB = '';

  beforeAll(async () => {
    await seedBaseline();
    await actAs(ACTORS.adminB);
    serviceB = await created(svc('Service B1 (fictif)', { trackStock: 1, stockQuantity: 40, minStockAlert: 5 }));
  });

  it('S-01 création nominale par un admin, prix entier, organisation et auteur corrects', async () => {
    await actAs(ACTORS.adminA);
    const r = await createService(svc('Service S01 (fictif)', { unitPrice: 150000, description: 'Audit' }));
    const row = r.success ? db.prepare('SELECT tenant_id, created_by, unitPrice FROM services WHERE id = ?').get(r.data.id) : null;
    const audit = r.success ? count(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ? AND action = 'CREATE'`, r.data.id) : 0;
    recordEvidence(LOT, 'S-01', { success: r.success, row, audit });
    expect(r.success).toBe(true);
    expect(row).toEqual({ tenant_id: TENANT_A, created_by: ACTORS.adminA.id, unitPrice: 150000 });
    expect(audit).toBe(1);
  });

  it('S-02 constat de droits : un user ne peut ni créer, ni modifier, ni supprimer un service', async () => {
    await actAs(ACTORS.userA);
    const creation = await createService(svc('Service S02 (fictif)'));
    const modification = await updateService(serviceB, svc('X'));
    const suppression = await deleteService(serviceB);
    recordEvidence(LOT, 'S-02', { creation, modification, suppression });
    expect(creation.success).toBe(false);
    expect(modification.success).toBe(false);
    expect(suppression.success).toBe(false);
  });

  it('S-03 prix : décimal et négatif refusés, zéro accepté', async () => {
    await actAs(ACTORS.adminA);
    const decimal = await createService(svc('Service S03a', { unitPrice: 1500.5 }));
    const negatif = await createService(svc('Service S03b', { unitPrice: -1 }));
    const zero = await createService(svc('Service S03c (gratuit)', { unitPrice: 0 }));
    recordEvidence(LOT, 'S-03', { decimal: decimal.success, negatif: negatif.success, zero: zero.success });
    expect(decimal.success).toBe(false);
    expect(negatif.success).toBe(false);
    expect(zero.success).toBe(true);
  });

  it('S-04 doublon dans la même organisation refusé ; même nom ailleurs autorisé', async () => {
    await actAs(ACTORS.adminA);
    const doublon = await createService(svc('  service s01 (FICTIF) '));
    const autreOrga = await createService(svc('Service B1 (fictif)'));
    recordEvidence(LOT, 'S-04', { doublon, autreOrga: autreOrga.success });
    expect(doublon.success).toBe(false);
    expect(autreOrga.success).toBe(true);
  });

  it('S-05 stock initial négatif refusé (invariant : stock ≥ 0)', async () => {
    await actAs(ACTORS.adminA);
    const r = await createService(svc('Service S05 (fictif)', { trackStock: 1, stockQuantity: -5, minStockAlert: -2 }));
    const row = r.success ? db.prepare('SELECT stockQuantity, minStockAlert FROM services WHERE id = ?').get(r.data.id) : null;
    recordEvidence(LOT, 'S-05', { success: r.success, row });
    expect(r.success).toBe(false);
  });

  it('S-06 traçabilité : le stock initial d’un service suivi apparaît dans l’historique des mouvements', async () => {
    await actAs(ACTORS.adminA);
    const id = await created(svc('Service S06 (fictif)', { trackStock: 1, stockQuantity: 10, minStockAlert: 2 }));
    const hist = await getStockMovements(id);
    const mouvements = hist.success ? (hist.data as unknown[]).length : -1;
    recordEvidence(LOT, 'S-06', { stockQuantity: 10, mouvements });
    expect(mouvements).toBeGreaterThan(0);
  });

  it('S-07 traçabilité : modifier la quantité en stock par la fiche service laisse une trace de mouvement', async () => {
    await actAs(ACTORS.adminA);
    const id = await created(svc('Service S07 (fictif)', { trackStock: 1, stockQuantity: 10, minStockAlert: 2 }));
    const avant = count('SELECT COUNT(*) AS c FROM stock_movements WHERE serviceId = ?', id);
    const r = await updateService(id, svc('Service S07 (fictif)', { trackStock: 1, stockQuantity: 50, minStockAlert: 2 }));
    const stock = (db.prepare('SELECT stockQuantity FROM services WHERE id = ?').get(id) as { stockQuantity: number }).stockQuantity;
    const apres = count('SELECT COUNT(*) AS c FROM stock_movements WHERE serviceId = ?', id);
    recordEvidence(LOT, 'S-07', { update: r.success, stockApres: stock, mouvementsAvant: avant, mouvementsApres: apres });
    expect(r.success).toBe(true);
    expect(stock === 10 || apres > avant).toBe(true);
  });

  it('S-08 isolation : lecture, modification, suppression du service d’une autre organisation impossibles', async () => {
    await actAs(ACTORS.adminA);
    const lu = await getServiceById(serviceB);
    const modifie = await updateService(serviceB, svc('Piraté par A', { unitPrice: 1 }));
    const supprime = await deleteService(serviceB);
    const liste = await getServices();
    const fuite = liste.success && liste.data.some((s) => s.id === serviceB);
    const rowB = db.prepare('SELECT name, unitPrice, deletedAt, tenant_id FROM services WHERE id = ?').get(serviceB);
    recordEvidence(LOT, 'S-08', { lu: lu.success, modifie, supprime, fuite, rowB });
    expect(lu.success).toBe(false);
    expect(modifie.success).toBe(false);
    expect(supprime.success).toBe(false);
    expect(fuite).toBe(false);
    expect(rowB).toEqual({ name: 'Service B1 (fictif)', unitPrice: 25000, deletedAt: null, tenant_id: TENANT_B });
  });

  it('S-09 suppression logique ; constat sur un service utilisé par une facture', async () => {
    await actAs(ACTORS.adminA);
    const libre = await created(svc('Service S09 libre (fictif)'));
    const utilise = await created(svc('Service S09 utilisé (fictif)'));
    insertInvoiceFixture({ id: 'audit08-inv-s09', clientId: 'audit08-client-a1', clientName: 'Client A1 (fictif)', tenantId: TENANT_A, status: 'UNPAID', total: 25000, createdBy: ACTORS.adminA.id, serviceId: utilise });
    const delLibre = await deleteService(libre);
    const delUtilise = await deleteService(utilise);
    const rowLibre = db.prepare('SELECT deletedAt FROM services WHERE id = ?').get(libre) as { deletedAt: string | null };
    const facture = await getInvoiceById('audit08-inv-s09');
    const recree = await createService(svc('Service S09 libre (fictif)'));
    recordEvidence(LOT, 'S-09', { delLibre: delLibre.success, delUtilise, factureLisible: facture.success, recree: recree.success });
    expect(delLibre.success).toBe(true);
    expect(rowLibre.deletedAt).not.toBeNull();
    expect(facture.success).toBe(true);
    expect(recree.success).toBe(true);
  });
});
