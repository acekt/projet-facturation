import { describe, it, expect, beforeEach } from 'vitest';
import db from '@/lib/db';
import { runMigrations } from '@/lib/db/migrations';
import { formatDate, parseDateInputToIso, getLocalTodayIso } from '@/lib/utils';
import {
  formatDate as uiFormatDate,
  parseDateInputToIso as uiParseDateInputToIso,
  getLocalTodayIso as uiGetLocalTodayIso,
} from '@workspace/ui/lib/utils';
import { generateAutoPaymentReference } from '@/components/pages/invoices/PaymentDialog';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { LedgerRepository } from '@/lib/repositories/LedgerRepository';

describe('Unification des Dates (JJ/MM/AAAA), Références et Tri Chronologique SQLite', () => {
  const tenantId = 'tenant-date-test';
  const userId = 'user-date-test';

  beforeEach(() => {
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all() as { name: string }[];
    db.pragma('foreign_keys = OFF');
    for (const table of tables) {
      if (table.name !== 'sqlite_sequence' && table.name !== 'sync_tombstones') {
        db.exec(`DELETE FROM ${table.name}`);
      }
    }
    db.pragma('foreign_keys = ON');
    runMigrations(db);
  });

  describe('1. Source Unique de Vérité (@workspace/ui/lib/utils réexporté par @/lib/utils)', () => {
    it('Expose exactement les mêmes helpers depuis @/lib/utils et @workspace/ui/lib/utils', () => {
      expect(formatDate).toBe(uiFormatDate);
      expect(parseDateInputToIso).toBe(uiParseDateInputToIso);
      expect(getLocalTodayIso).toBe(uiGetLocalTodayIso);
    });

    it('Formate toutes les dates valides en JJ/MM/AAAA sans décalage UTC', () => {
      expect(formatDate('2026-11-13')).toBe('13/11/2026');
      expect(formatDate('2026-11-13T00:15:00.000Z')).toBe('13/11/2026');
      expect(formatDate('2026-11-13 23:59:59')).toBe('13/11/2026');
      expect(formatDate('13/11/2026')).toBe('13/11/2026');
      expect(formatDate(new Date(2026, 10, 13, 12, 0, 0))).toBe('13/11/2026');
    });

    it('Évite tout "Invalid Date" sur les valeurs nulles, vides ou invalides', () => {
      expect(formatDate(null)).toBe('');
      expect(formatDate(undefined)).toBe('');
      expect(formatDate('')).toBe('');
      expect(formatDate('   ')).toBe('');
      expect(formatDate('not-a-date')).toBe('not-a-date');
      expect(formatDate(new Date('invalid'))).toBe('');
    });

    it('Parse JJ/MM/AAAA, YYYY-MM-DD* et Date vers le pivot interne YYYY-MM-DD', () => {
      expect(parseDateInputToIso('13/11/2026')).toBe('2026-11-13');
      expect(parseDateInputToIso('2026-11-13')).toBe('2026-11-13');
      expect(parseDateInputToIso('2026-11-13T18:45:00.000Z')).toBe('2026-11-13');
      expect(parseDateInputToIso('')).toBe('');
      expect(parseDateInputToIso(null)).toBe('');
    });

    it('Calcule getLocalTodayIso dans le fuseau Africa/Libreville (UTC+1) autour de minuit', () => {
      // 23:30 UTC le 13/11 correspond à 00:30 le 14/11 à Libreville (UTC+1)
      const nearMidnightUtc = new Date('2026-11-13T23:30:00.000Z');
      expect(getLocalTodayIso(nearMidnightUtc)).toBe('2026-11-14');

      const middayUtc = new Date('2026-11-14T12:00:00.000Z');
      expect(getLocalTodayIso(middayUtc)).toBe('2026-11-14');
    });
  });

  describe('2. Générateurs de Références (REG-JJMMAAAA-XXXX)', () => {
    it('Formate la date au format compact JJMMAAAA quelle que soit l entrée', () => {
      expect(generateAutoPaymentReference('2026-11-13')).toMatch(/^REG-13112026-\d{4}$/);
      expect(generateAutoPaymentReference('13/11/2026')).toMatch(/^REG-13112026-\d{4}$/);
      expect(generateAutoPaymentReference('2026-01-05T08:00:00.000Z')).toMatch(/^REG-05012026-\d{4}$/);
    });
  });

  describe('3. Tri Chronologique & Recherche SQLite (StockRepository & LedgerRepository)', () => {
    it('Enregistre un mouvement de stock avec timestamps explicites et trie " " vs "T" chronologiquement', () => {
      const serviceId = 'srv-stock-1';
      db.prepare(`
        INSERT INTO services (id, name, unitPrice, trackStock, stockQuantity, minStockAlert, tenant_id)
        VALUES (?, ?, ?, 1, 10, 5, ?)
      `).run(serviceId, 'Onduleur Pro', 50000, tenantId);

      const movRecorded = StockRepository.recordStockMovement(
        {
          serviceId,
          type: 'INVENTORY_IN',
          quantity: 5,
          referenceDoc: 'BR-001',
          notes: 'Approvisionnement test',
        },
        userId,
        tenantId
      );

      expect(movRecorded.success).toBe(true);
      expect(movRecorded.id).toBeTruthy();
      expect(movRecorded.newStock).toBe(15);

      const persistedMovement = db
        .prepare('SELECT previousStock, newStock, createdAt, updatedAt FROM stock_movements WHERE id = ?')
        .get(movRecorded.id) as {
        previousStock: number;
        newStock: number;
        createdAt: string;
        updatedAt: string;
      };
      expect(persistedMovement.previousStock).toBe(10);
      expect(persistedMovement.newStock).toBe(15);
      expect(persistedMovement.createdAt).toContain('T');
      expect(persistedMovement.updatedAt).toContain('T');

      const updatedService = db.prepare('SELECT stockQuantity, updated_at FROM services WHERE id = ?').get(serviceId) as {
        stockQuantity: number;
        updated_at: string | null;
      };
      expect(updatedService.stockQuantity).toBe(15);
      expect(updatedService.updated_at).toBeTruthy();

      db.prepare('DELETE FROM stock_movements WHERE serviceId = ?').run(serviceId);

      db.prepare(`
        INSERT INTO stock_movements (id, tenant_id, serviceId, type, quantity, previousStock, newStock, created_by, createdAt, updatedAt)
        VALUES (?, ?, ?, 'INVENTORY_IN', 2, 10, 12, ?, ?, ?)
      `).run('mov-early-t', tenantId, serviceId, userId, '2026-11-13T04:15:00.000Z', '2026-11-13T04:15:00.000Z');

      db.prepare(`
        INSERT INTO stock_movements (id, tenant_id, serviceId, type, quantity, previousStock, newStock, created_by, createdAt, updatedAt)
        VALUES (?, ?, ?, 'INVENTORY_OUT', 1, 12, 11, ?, ?, ?)
      `).run('mov-later-space', tenantId, serviceId, userId, '2026-11-13 09:30:00', '2026-11-13 09:30:00');

      const ordered = StockRepository.getStockMovements(serviceId, userId, tenantId) as Array<{ id: string }>;
      expect(ordered).toHaveLength(2);
      expect(ordered[0].id).toBe('mov-later-space');
      expect(ordered[1].id).toBe('mov-early-t');
    });

    it('Recherche les écritures par date JJ/MM/AAAA dans LedgerRepository et trie " " vs "T" dans la même journée', () => {
      db.prepare(`
        INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, createdAt)
        VALUES (?, ?, '2026-11-13', 'IN', 'Ventes & Facturation', 'Encaissement matin', 25000, 'Espèces', '2026-11-13T03:10:00.000Z')
      `).run('led-early-t', tenantId);

      db.prepare(`
        INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, createdAt)
        VALUES (?, ?, '2026-11-13', 'OUT', 'Fournitures & Matériel', 'Achat après-midi', 8000, 'Virement', '2026-11-13 14:20:00')
      `).run('led-later-space', tenantId);

      const ordered = LedgerRepository.findAll({ tenantId });
      expect(ordered).toHaveLength(2);
      expect(ordered[0].id).toBe('led-later-space');
      expect(ordered[1].id).toBe('led-early-t');

      const byFrenchDate = LedgerRepository.findAll({ tenantId, search: ' 13/11/2026 ' });
      expect(byFrenchDate).toHaveLength(2);

      const summary = LedgerRepository.getSummary({ tenantId, search: '13/11/2026' });
      expect(summary.totalIn).toBe(25000);
      expect(summary.totalOut).toBe(8000);
    });
  });
});
