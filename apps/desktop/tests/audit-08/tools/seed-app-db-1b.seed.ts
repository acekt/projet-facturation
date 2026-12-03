/**
 * OUTIL D'AUDIT — Mission 08, lot 1B. Prépare une base SYNTHÉTIQUE pour les parcours d'interface U-05 et U-06.
 * Même usage que seed-app-db.seed.ts (AUDIT08_DIR, AUDIT08_DB_PATH, AUDIT08_INCLUDE).
 * Contenu : jeu de référence + un article suivi (stock 10) + deux factures émises :
 *  - FAC à annuler : 4 articles, créée par l'admin A (stock 10 → 6) ;
 *  - FAC à encaisser : une prestation de 100 000 HT, créée par le user A (seul autorisé à l'encaisser, constat P-05).
 */
import { it, expect } from 'vitest';
import db from '@/lib/db';
import { ACTORS, actAs, harness, recordEvidence, seedBaseline } from '../harness/fixtures';
import { newInvoice, stockOf, trackedService } from '../lot-1b/_helpers';

it('prépare la base de l’application (lot 1B)', async () => {
  await seedBaseline();
  const article = await trackedService('Article UI B (fictif)', 10, 10_000);
  const aAnnuler = await newInvoice(ACTORS.adminA, [{ serviceId: article, description: 'Article UI B', quantity: 4, unitPrice: 10_000 }]);
  const aEncaisser = await newInvoice(ACTORS.userA, [{ description: 'Prestation UI B', quantity: 1, unitPrice: 100_000 }]);
  await actAs(null);
  db.pragma('wal_checkpoint(TRUNCATE)');
  const facts = { dbPath: harness().dbPath, article, stock: stockOf(article), aAnnuler, aEncaisser };
  recordEvidence('lot-1b-seed', 'seed', facts);
  expect(stockOf(article)).toBe(6);
});
