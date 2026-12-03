/**
 * OUTIL D'AUDIT — Mission 08. Prépare une base SYNTHÉTIQUE pour lancer l'application réelle (Playwright).
 * Non exécuté par les lots (motif `*.seed.ts`). Usage, depuis PowerShell dans apps/desktop :
 *   $env:AUDIT08_DIR = "<dossier d'audit>"; $env:AUDIT08_DB_PATH = "<dossier d'audit>\app-1a.sqlite"
 *   $env:AUDIT08_INCLUDE = "tests/audit-08/tools/seed-app-db.seed.ts"
 *   npx vitest run --config tests/audit-08/vitest.audit-08.config.ts
 * Le fichier ne doit pas exister : la base est créée et migrée par le vrai code, puis remplie.
 */
import { it, expect } from 'vitest';
import db from '@/lib/db';
import { createService } from '@/app/actions/service.actions';
import { ACTORS, actAs, count, harness, recordEvidence, seedBaseline } from '../harness/fixtures';

it('prépare la base de l’application', async () => {
  await seedBaseline();
  await actAs(ACTORS.adminA);
  const tracked = await createService({ name: 'Article UI A1 (fictif)', category: 'Marchandises', unitPrice: 5000, trackStock: 1, stockQuantity: 20, minStockAlert: 5 } as Parameters<typeof createService>[0]);
  const plain = await createService({ name: 'Prestation UI A1 (fictif)', category: 'Prestation de services', unitPrice: 75000 } as Parameters<typeof createService>[0]);
  await actAs(null);
  db.pragma('wal_checkpoint(TRUNCATE)');
  const facts = {
    dbPath: harness().dbPath,
    users: count('SELECT COUNT(*) AS c FROM users'),
    services: count('SELECT COUNT(*) AS c FROM services'),
    trackedId: tracked.success ? tracked.data.id : tracked.error,
    plain: plain.success,
  };
  recordEvidence('lot-1a-seed', 'seed', facts);
  expect(tracked.success && plain.success).toBe(true);
});
