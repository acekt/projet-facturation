/**
 * M5 (complément de l'ADR-0100) — performance par collaborateur : une facture n'est rattachée à un compte que par son
 * identifiant stable (`created_by = users.id`).
 *  - plus aucun rattachement par nom de connexion, nom affiché ou motif `usr-<nom>` ;
 *  - un auteur absent de `users` reste inconnu : il n'est compté au profit d'aucun compte (données historiques, BD-10) ;
 *  - aucune ligne de la base n'est modifiée par la lecture.
 * Base de test en mémoire, aucun appel réseau.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import db from '@/lib/db';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';

const TENANT = 'tenant-m5';

function facture(id: string, createdBy: string, total: number) {
  db.prepare(`INSERT INTO invoices (id, tenant_id, number, clientId, clientName, date, dueDate, total, status, created_by)
    VALUES (?, ?, ?, 'cli-m5', 'Client M5 (fictif)', '2026-12-05', '2026-12-31', ?, 'UNPAID', ?)`)
    .run(id, TENANT, `FAC-M5-${id}`, total, createdBy);
}

beforeEach(() => {
  for (const t of ['payments', 'invoice_items', 'invoices', 'clients', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-m5', 'admin_m5', 'hash', 'Admin M5', 'admin@m5.test', 'admin', 1, '${TENANT}'),
    ('op-m5', 'jean.dupont', 'hash', 'Jean Dupont', 'jean@m5.test', 'user', 1, '${TENANT}')`).run();
  db.prepare(`INSERT INTO clients (id, tenant_id, name, phone, created_by) VALUES ('cli-m5', ?, 'Client M5 (fictif)', '+241 000 00 05', 'admin-m5')`).run(TENANT);

  facture('par-id', 'op-m5', 100_000); // seul rattachement valide
  facture('par-username', 'jean.dupont', 200_000);
  facture('par-motif-demo', 'usr-jean-dupont', 300_000);
  facture('par-nom', 'jean dupont', 400_000);
  facture('auteur-absent', 'usr-inconnu', 500_000);
});

describe('M5 — performance par collaborateur, rattachement par identifiant seulement', () => {
  it("seule la facture dont l'auteur est l'identifiant du compte lui est comptée", () => {
    const rows = MetricsRepository.getUserPerformance('admin', TENANT);
    const jean = rows.find((r) => r.name === 'Jean Dupont');
    expect(jean).toEqual({ name: 'Jean Dupont', docsCount: 1, totalRevenue: 100_000 });
  });

  it('les auteurs absents de users ne sont comptés au profit de personne', () => {
    const rows = MetricsRepository.getUserPerformance('admin', TENANT);
    const totalCompte = rows.reduce((acc, r) => acc + Number(r.totalRevenue || 0), 0);
    expect(totalCompte).toBe(100_000);
  });

  it("la lecture ne modifie aucun auteur enregistré", () => {
    MetricsRepository.getUserPerformance('admin', TENANT);
    const auteurs = (db.prepare('SELECT created_by FROM invoices ORDER BY id').all() as Array<{ created_by: string }>).map((r) => r.created_by);
    expect(auteurs).toEqual(['usr-inconnu', 'op-m5', 'usr-jean-dupont', 'jean dupont', 'jean.dupont']);
  });

  it("l'opérateur ne reçoit pas la performance de l'équipe", () => {
    expect(MetricsRepository.getUserPerformance('user', TENANT)).toEqual([]);
  });
});
