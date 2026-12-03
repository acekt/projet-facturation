/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : PREMIÈRES OBSERVATIONS de performance (pas le banc de la phase 4).
 * Deux paliers synthétiques dans l'organisation A, insérés directement en SQL (contexte, pas parcours audité) :
 *  - M : 2 000 clients, 500 services (moitié suivis en stock), 5 000 mouvements ;
 *  - L : 20 000 clients, 2 000 services, 50 000 mouvements.
 * Chaque action est mesurée 5 fois (médiane, min, max), via les vraies Server Actions, sur base temporaire.
 * Les conditions (mémoire libre, Node, plate-forme) sont consignées : la machine était saturée en mémoire (O-05).
 */
import { describe, it, expect, beforeAll } from 'vitest';
import os from 'os';
import crypto from 'crypto';
import db from '@/lib/db';
import { getClients, createClient } from '@/app/actions/client.actions';
import { getServices } from '@/app/actions/service.actions';
import { getStockCatalog, getLowStockAlerts, getStockMovements, recordStockMovement } from '@/app/actions/stock.actions';
import { ACTORS, TENANT_A, actAs, count, recordEvidence, seedBaseline, timeIt } from '../harness/fixtures';

const LOT = 'lot-1a-perf';
const HOT = 'audit08-perf-hot-service';

function grow(targetClients: number, targetServices: number, targetMovements: number): void {
  const insC = db.prepare(`INSERT INTO clients (id, name, email, phone, status, tenant_id, created_by) VALUES (?, ?, ?, '+241 00 00 00 00', 'active', ?, ?)`);
  const insS = db.prepare(`INSERT INTO services (id, name, category, unitPrice, created_by, tenant_id, trackStock, stockQuantity, minStockAlert, unit) VALUES (?, ?, 'Marchandises', 1000, ?, ?, ?, ?, 5, 'Unité')`);
  const insM = db.prepare(`INSERT INTO stock_movements (id, tenant_id, serviceId, type, quantity, previousStock, newStock, referenceDoc, notes, created_by, createdAt, updatedAt) VALUES (?, ?, ?, 'INVENTORY_IN', 1, ?, ?, NULL, NULL, ?, ?, ?)`);
  db.transaction(() => {
    if (!db.prepare('SELECT 1 FROM services WHERE id = ?').get(HOT)) insS.run(HOT, 'Article chaud perf (fictif)', ACTORS.adminA.id, TENANT_A, 1, 1_000_000);
    for (let i = count(`SELECT COUNT(*) AS c FROM clients WHERE tenant_id = ?`, TENANT_A); i < targetClients; i++) {
      insC.run(crypto.randomUUID(), `Client perf ${String(i).padStart(6, '0')} (fictif)`, `perf${i}@audit08.test`, TENANT_A, ACTORS.adminA.id);
    }
    const services = count(`SELECT COUNT(*) AS c FROM services WHERE tenant_id = ?`, TENANT_A);
    for (let i = services; i < targetServices; i++) {
      insS.run(crypto.randomUUID(), `Service perf ${String(i).padStart(6, '0')} (fictif)`, ACTORS.adminA.id, TENANT_A, i % 2, i % 7);
    }
    const mvts = count(`SELECT COUNT(*) AS c FROM stock_movements WHERE tenant_id = ?`, TENANT_A);
    const now = new Date().toISOString();
    for (let i = mvts; i < targetMovements; i++) insM.run(crypto.randomUUID(), TENANT_A, HOT, i, i + 1, ACTORS.adminA.id, now, now);
  })();
}

async function measureTier(tier: string): Promise<Record<string, unknown>> {
  await actAs(ACTORS.adminA);
  let n = 0;
  const clients = await getClients();
  const results: Record<string, unknown> = {
    volumes: {
      clients: count(`SELECT COUNT(*) AS c FROM clients WHERE tenant_id = ?`, TENANT_A),
      services: count(`SELECT COUNT(*) AS c FROM services WHERE tenant_id = ?`, TENANT_A),
      mouvements: count(`SELECT COUNT(*) AS c FROM stock_movements WHERE tenant_id = ?`, TENANT_A),
    },
    payloadGetClientsOctets: JSON.stringify(clients).length,
    getClients: await timeIt(() => getClients()),
    createClient: await timeIt(() => createClient({ name: `Client mesure ${tier} ${n++}`, phone: '+241 01 01 01 01' })),
    getServices: await timeIt(() => getServices()),
    getStockCatalog: await timeIt(() => getStockCatalog()),
    getLowStockAlerts: await timeIt(() => getLowStockAlerts()),
    getStockMovementsArticleChaud: await timeIt(() => getStockMovements(HOT)),
    recordStockMovement: await timeIt(() => recordStockMovement({ serviceId: HOT, type: 'INVENTORY_IN', quantity: 1 })),
  };
  return results;
}

describe('Lot 1A — premières observations de performance', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('P-00 conditions de mesure', () => {
    const facts = {
      memoireLibreMo: Math.round(os.freemem() / 1048576),
      memoireTotaleMo: Math.round(os.totalmem() / 1048576),
      node: process.version,
      plateforme: `${os.platform()} ${os.release()}`,
      cpu: os.cpus()[0]?.model,
      coeurs: os.cpus().length,
      journal: String(db.pragma('journal_mode', { simple: true })),
    };
    recordEvidence(LOT, 'P-00', facts);
    expect(facts.journal).toBe('wal');
  });

  it('P-01 palier M (2 000 clients, 500 services, 5 000 mouvements)', async () => {
    const t0 = performance.now();
    grow(2_000, 500, 5_000);
    const r = { insertionMs: Math.round(performance.now() - t0), ...(await measureTier('M')) };
    recordEvidence(LOT, 'P-01', r);
    expect(r).toHaveProperty('volumes');
  });

  it('P-02 palier L (20 000 clients, 2 000 services, 50 000 mouvements)', async () => {
    const t0 = performance.now();
    grow(20_000, 2_000, 50_000);
    const r = { insertionMs: Math.round(performance.now() - t0), ...(await measureTier('L')) };
    recordEvidence(LOT, 'P-02', r);
    expect(r).toHaveProperty('volumes');
  });

  it('P-03 plans d’exécution des contrôles de doublon et de l’historique', () => {
    const plan = (sql: string, ...p: unknown[]) => (db.prepare(`EXPLAIN QUERY PLAN ${sql}`).all(...p) as Array<{ detail: string }>).map((x) => x.detail);
    const facts = {
      doublonNomClient: plan(`SELECT id FROM clients WHERE lower(trim(name)) = lower(trim(?)) AND deletedAt IS NULL AND tenant_id = ?`, 'x', TENANT_A),
      doublonEmailClient: plan(`SELECT id FROM clients WHERE lower(email) = lower(?) AND deletedAt IS NULL AND tenant_id = ?`, 'x', TENANT_A),
      listeClients: plan(`SELECT * FROM clients WHERE deletedAt IS NULL AND tenant_id = ? ORDER BY name ASC`, TENANT_A),
      historiqueStock: plan(`SELECT * FROM stock_movements WHERE serviceId = ? AND deletedAt IS NULL AND tenant_id = ? ORDER BY datetime(replace(createdAt, 'T', ' ')) DESC, rowid DESC`, HOT, TENANT_A),
    };
    recordEvidence(LOT, 'P-03', facts);
    expect(facts.listeClients.length).toBeGreaterThan(0);
  });
});
