/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : listes personnalisables (W17, M19).
 * Attendus : isolation par organisation (AGENTS.md) ; pas de doublon (contrainte UNIQUE(tenant_id, groupKey, value)) ;
 * validation de la saisie. Les autres points sont des constats (aucune règle documentée).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import { getCustomSelectOptionsAction, addCustomSelectOptionAction, removeCustomSelectOptionAction } from '@/app/actions/custom-options.actions';
import { ACTORS, TENANT_A, TENANT_B, actAs, count, recordEvidence, seedBaseline } from '../harness/fixtures';

const LOT = 'lot-1a-options';
const GROUP = 'service.unit';

describe('Lot 1A — Listes personnalisables', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('O-01 ajout nominal par un user, visible dans la liste de son organisation', async () => {
    await actAs(ACTORS.userA);
    const add = await addCustomSelectOptionAction({ groupKey: GROUP, value: 'Carton' });
    const liste = await getCustomSelectOptionsAction(GROUP);
    recordEvidence(LOT, 'O-01', { add, liste });
    expect(add.success).toBe(true);
    expect(JSON.stringify(liste)).toContain('Carton');
  });

  it('O-02 ajout en double (casse différente) : aucune ligne en double', async () => {
    await actAs(ACTORS.adminA);
    const r = await addCustomSelectOptionAction({ groupKey: GROUP, value: 'CARTON' });
    const n = count(`SELECT COUNT(*) AS c FROM custom_select_options WHERE tenant_id = ? AND groupKey = ? AND lower(value) = 'carton'`, TENANT_A, GROUP);
    recordEvidence(LOT, 'O-02', { r, lignes: n });
    expect(n).toBe(1);
  });

  it('O-03 isolation : l’organisation B ne voit pas les options de A et peut créer la même valeur', async () => {
    await actAs(ACTORS.userB);
    const listeB = await getCustomSelectOptionsAction(GROUP);
    const addB = await addCustomSelectOptionAction({ groupKey: GROUP, value: 'Carton' });
    const lignesB = count(`SELECT COUNT(*) AS c FROM custom_select_options WHERE tenant_id = ? AND groupKey = ?`, TENANT_B, GROUP);
    recordEvidence(LOT, 'O-03', { listeB, addB: addB.success, lignesB });
    expect(JSON.stringify(listeB)).not.toContain('Carton');
    expect(addB.success).toBe(true);
    expect(lignesB).toBe(1);
  });

  it('O-04 retrait : l’option est masquée, pas supprimée physiquement', async () => {
    await actAs(ACTORS.adminA);
    const r = await removeCustomSelectOptionAction({ groupKey: GROUP, value: 'Carton' });
    const row = count(`SELECT COUNT(*) AS c FROM custom_select_options WHERE tenant_id = ? AND groupKey = ? AND lower(value) = 'carton' AND isDeleted = 1`, TENANT_A, GROUP);
    recordEvidence(LOT, 'O-04', { r, ligneMasquee: row });
    expect(r.success).toBe(true);
    expect(row).toBe(1);
  });

  it('O-05 refus : session anonyme, valeur vide, valeur trop longue', async () => {
    await actAs(null);
    const anonyme = await addCustomSelectOptionAction({ groupKey: GROUP, value: 'Palette' });
    await actAs(ACTORS.adminA);
    const vide = await addCustomSelectOptionAction({ groupKey: GROUP, value: '   ' });
    const longue = await addCustomSelectOptionAction({ groupKey: GROUP, value: 'x'.repeat(256) });
    recordEvidence(LOT, 'O-05', { anonyme, vide, longue: longue.success });
    expect(anonyme.success).toBe(false);
    expect(vide.success).toBe(false);
    expect(longue.success).toBe(false);
  });

  it('O-06 constats : groupe arbitraire accepté ? options tracées dans le journal d’audit ?', async () => {
    await actAs(ACTORS.userA);
    const arbitraire = await addCustomSelectOptionAction({ groupKey: 'groupe.inexistant.audit08', value: 'Valeur libre' });
    const audits = count(`SELECT COUNT(*) AS c FROM audit_logs WHERE tenant_id = ? AND (entityType LIKE '%option%' OR details LIKE '%Carton%')`, TENANT_A);
    recordEvidence(LOT, 'O-06', { groupeArbitraireAccepte: arbitraire.success, tracesAudit: audits });
    expect(typeof arbitraire.success).toBe('boolean');
  });
});
