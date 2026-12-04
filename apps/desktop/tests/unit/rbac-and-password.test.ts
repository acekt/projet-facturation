import { describe, it, expect, beforeEach } from 'vitest';
import db from '@/lib/db';
import { UserRepository } from '@/lib/repositories/UserRepository';
import { Permissions } from '@/lib/permissions';
import { navItems } from '@/components/layout/navigation';
import { changePasswordSchema } from '@/lib/validations';

describe('Phase 3 — RBAC Matrix Harmonization & Mandatory Password Change', () => {
  beforeEach(() => {
    db.exec(`
      DELETE FROM pending_cloud_members;
      DELETE FROM users;
    `);
  });

  describe('1. RBAC Matrix Alignment (store.ts & navigation.tsx)', () => {
    // Lot L4 (ADR-0100) : l'ancienne matrice du store est supprimée ; on vérifie la table unique `lib/permissions.ts`.
    it("donne à l'administrateur tous les droits d'administration", () => {
      expect(Permissions.manageUsers('admin')).toBe(true);
      expect(Permissions.viewAuditLog('admin')).toBe(true);
      expect(Permissions.manageCompanySettings('admin')).toBe(true);
      expect(Permissions.manageClients('admin')).toBe(true);
      expect(Permissions.manageCatalog('admin')).toBe(true);
      expect(Permissions.createQuote('admin')).toBe(true);
      expect(Permissions.createInvoice('admin')).toBe(true);
    });

    it("laisse l'opérateur travailler (clients, devis, factures) sans droits d'administration", () => {
      expect(Permissions.viewCompanySettings('user')).toBe(true);
      expect(Permissions.viewTeamDocuments('user')).toBe(true);
      expect(Permissions.manageClients('user')).toBe(true);
      expect(Permissions.createQuote('user')).toBe(true);
      expect(Permissions.createInvoice('user')).toBe(true);

      expect(Permissions.manageUsers('user')).toBe(false);
      expect(Permissions.viewAuditLog('user')).toBe(false);
      expect(Permissions.manageCompanySettings('user')).toBe(false);
      expect(Permissions.manageCatalog('user')).toBe(false);
      expect(Permissions.deleteClient('user')).toBe(false);
    });

    it('aligns sidebar navigation items with role permissions for admin and operator', () => {
      const adminNavIds = navItems
        .filter((item) => item.roles.includes('admin'))
        .map((item) => item.id);
      const userNavIds = navItems
        .filter((item) => item.roles.includes('user'))
        .map((item) => item.id);

      expect(adminNavIds).toEqual([
        'dashboard',
        'ledger',
        'invoices',
        'quotes',
        'credit-notes',
        'clients',
        'services',
        'stock',
        'users',
        'audit',
        'settings',
      ]);

      expect(userNavIds).toEqual([
        'dashboard',
        'ledger',
        'invoices',
        'quotes',
        'credit-notes',
        'clients',
        'services',
        'stock',
        'settings',
      ]);
      expect(userNavIds).not.toContain('users');
      expect(userNavIds).not.toContain('audit');
    });
  });

  describe('2. Mandatory Password Change (force_password_change)', () => {
    it('persists force_password_change = 1 when creating a new user in UserRepository', () => {
      UserRepository.create({
        id: 'user-temp-pwd-1',
        name: 'Opérateur Test',
        email: 'operateur@gabon.ga',
        username: 'operateur@gabon.ga',
        password: 'hashed_temp_password',
        role: 'user',
        is_active: 1,
        force_password_change: 1,
        tenant_id: 'tenant-1',
      });

      const created = UserRepository.findById('user-temp-pwd-1');
      expect(created).toBeDefined();
      expect(created?.force_password_change).toBe(1);
    });

    it('clears force_password_change when password is updated', () => {
      UserRepository.create({
        id: 'user-temp-pwd-2',
        name: 'Admin Secondaire',
        email: 'admin2@gabon.ga',
        username: 'admin2@gabon.ga',
        password: 'hashed_temp_password',
        role: 'admin',
        is_active: 1,
        force_password_change: 1,
        tenant_id: 'tenant-1',
      });

      UserRepository.update('user-temp-pwd-2', {
        password: 'hashed_new_personal_password',
        force_password_change: 0,
      });

      const updated = UserRepository.findById('user-temp-pwd-2');
      expect(updated?.force_password_change).toBe(0);
      expect(updated?.password).toBe('hashed_new_personal_password');
    });

    it('validates password complexity in changePasswordSchema', () => {
      expect(
        changePasswordSchema.safeParse({ newPassword: 'short' }).success
      ).toBe(false);
      expect(
        changePasswordSchema.safeParse({ newPassword: 'alllowercase123' }).success
      ).toBe(false);
      expect(
        changePasswordSchema.safeParse({ newPassword: 'NoDigitsPassword' }).success
      ).toBe(false);
      expect(
        changePasswordSchema.safeParse({ newPassword: 'ValidPassword2026' }).success
      ).toBe(true);
    });
  });
});
