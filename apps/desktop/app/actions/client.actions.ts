"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { clientSchema, clientUpdateSchema } from '@/lib/validations';
import crypto from 'crypto';
import type { ClientCreateRequest, ClientUpdateRequest, DbClient } from '@/lib/types/api';
import { Permissions } from '@/lib/permissions';
import { plural } from '@/lib/utils/french';

type ActionResponse<T> =
  | { success: true; data: T; error?: never; details?: never }
  | { success: false; data?: never; error: string; details?: any };

export async function getClients(): Promise<ActionResponse<DbClient[]>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const sql = `SELECT * FROM clients WHERE deletedAt IS NULL${tf.sql} ORDER BY name ASC`;
    const clients = db.prepare(sql).all(...tf.params) as DbClient[];
    return { success: true, data: clients };
  } catch (error) {
    console.error('[Action getClients] Error:', error);
    return { success: false, error: 'Failed to fetch clients' };
  }
}

export async function getClientById(id: string): Promise<ActionResponse<DbClient>> {
  try {
    const session = await getSession();
    if (!session) return { success: false, error: 'Unauthorized' };
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.viewTeamDocuments(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const client = db.prepare(`SELECT * FROM clients WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbClient | undefined;
    if (!client) return { success: false, error: 'Client not found' };

    return { success: true, data: client };
  } catch (error) {
    console.error('[Action getClientById] Error:', error);
    return { success: false, error: 'Failed to fetch client' };
  }
}

export async function createClient(data: ClientCreateRequest): Promise<ActionResponse<DbClient>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.manageClients(session.role)) return { success: false, error: 'Forbidden' };

    const validation = clientSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const { name, email, phone, address, nif, rccm, status } = validation.data;
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);

    if (name && name.trim() !== '') {
      const duplicateName = db.prepare(`SELECT id FROM clients WHERE lower(trim(name)) = lower(trim(?)) AND deletedAt IS NULL${tf.sql}`).get(name.trim(), ...tf.params);
      if (duplicateName) return { success: false, error: 'Un client avec ce nom existe déjà', details: { name: ['Un client avec ce nom existe déjà.'] } };
    }

    if (email && email.trim() !== '') {
      const duplicate = db.prepare(`SELECT id FROM clients WHERE lower(email) = lower(?) AND deletedAt IS NULL${tf.sql}`).get(email.trim(), ...tf.params);
      if (duplicate) return { success: false, error: 'Un client avec cette adresse e-mail existe déjà', details: { email: ['Un client avec cette adresse e-mail existe déjà.'] } };
    }

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO clients (id, name, email, phone, address, nif, rccm, status, created_by, tenant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, name.trim(), email && email.trim() !== '' ? email.trim() : null, phone || null, address || null, nif && nif.trim() !== '' ? nif.trim() : null, rccm && rccm.trim() !== '' ? rccm.trim() : null, status || 'active', session.userId, activeTenantId);

    logAudit('CREATE', 'client', id, `Nouveau client créé: ${name.trim()}`, session.userId, session.name || session.username || null, activeTenantId);

    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as DbClient;
    return { success: true, data: client };
  } catch (error) {
    console.error('[Action createClient] Error:', error);
    return { success: false, error: 'Failed to create client' };
  }
}

export async function updateClient(id: string, data: ClientUpdateRequest): Promise<ActionResponse<DbClient>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.manageClients(session.role)) return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const existingClient = db.prepare(`SELECT * FROM clients WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbClient | undefined;
    if (!existingClient) return { success: false, error: 'Client not found' };

    const validation = clientUpdateSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const { name, email, phone, address, nif, rccm, status } = validation.data;

    // M08-008 : même règle d'unicité du nom qu'à la création (le client lui-même excepté).
    const duplicateName = db.prepare(`SELECT id FROM clients WHERE lower(trim(name)) = lower(trim(?)) AND id != ? AND deletedAt IS NULL${tf.sql}`).get(name.trim(), id, ...tf.params);
    if (duplicateName) return { success: false, error: 'Un client avec ce nom existe déjà', details: { name: ['Un client avec ce nom existe déjà.'] } };

    if (email && email.trim() !== '') {
      const duplicate = db.prepare(`SELECT id FROM clients WHERE lower(email) = lower(?) AND id != ? AND deletedAt IS NULL${tf.sql}`).get(email.trim(), id, ...tf.params);
      if (duplicate) return { success: false, error: 'Un client avec cette adresse e-mail existe déjà', details: { email: ['Un client avec cette adresse e-mail existe déjà.'] } };
    }

    // M08-007 : seuls les champs transmis sont modifiés. Un champ absent (undefined) garde sa valeur ;
    // un champ transmis vide ou nul est effacé, comme avant. L'interface envoie toujours la fiche complète.
    const keep = <T,>(incoming: T | undefined, current: T) => (incoming === undefined ? current : incoming);
    const nextEmail = keep(email, existingClient.email);
    const nextPhone = keep(phone, existingClient.phone);
    const nextAddress = keep(address, existingClient.address);
    const nextNif = keep(nif, existingClient.nif);
    const nextRccm = keep(rccm, existingClient.rccm);

    db.prepare('UPDATE clients SET name = ?, email = ?, phone = ?, address = ?, nif = ?, rccm = ?, status = COALESCE(?, status) WHERE id = ?')
      .run(
        name.trim(),
        nextEmail && nextEmail.trim() !== '' ? nextEmail.trim() : null,
        nextPhone || null,
        nextAddress || null,
        nextNif && nextNif.trim() !== '' ? nextNif.trim() : null,
        nextRccm && nextRccm.trim() !== '' ? nextRccm.trim() : null,
        status || null,
        id
      );

    // Revue M4 : l'adresse e-mail de la fiche est le seul destinataire accepté pour l'envoi des documents ; son
    // changement est tracé avec l'ancienne et la nouvelle valeur. Aucune règle d'accès n'est modifiée.
    const previousEmail = (existingClient.email || '').trim();
    const storedEmail = nextEmail && nextEmail.trim() !== '' ? nextEmail.trim() : '';
    const emailChange = previousEmail.toLowerCase() !== storedEmail.toLowerCase()
      ? ` ; e-mail : ${previousEmail || '(vide)'} → ${storedEmail || '(vide)'}`
      : '';
    logAudit('UPDATE', 'client', id, `Client mis à jour: ${name.trim()}${emailChange}`, session.userId, session.name || session.username || null, activeTenantId);

    const client = db.prepare('SELECT * FROM clients WHERE id = ?').get(id) as DbClient;
    return { success: true, data: client };
  } catch (error) {
    console.error('[Action updateClient] Error:', error);
    return { success: false, error: 'Failed to update client' };
  }
}

export async function deleteClient(id: string): Promise<ActionResponse<boolean>> {
  try {
    const session = await getSession();
    if (!session || !session.userId) return { success: false, error: 'Unauthorized' };
    if (!Permissions.deleteClient(session.role)) return { success: false, error: 'Forbidden' };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const tf = buildTenantFilter(activeTenantId);
    const client = db.prepare(`SELECT * FROM clients WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(id, ...tf.params) as DbClient | undefined;
    if (!client) return { success: false, error: 'Client not found' };

    // Vérification de sécurité comptable : interdire la suppression si des factures impayées existent
    // Reste dû = total − paiements − avoirs actifs (ADR-0106) : le message annonçait le total des factures.
    const unpaid = db.prepare(`
      SELECT COUNT(*) AS count, COALESCE(SUM(MAX(0, i.total
        - COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoiceId = i.id AND p.deletedAt IS NULL), 0)
        - COALESCE((SELECT SUM(cn.total) FROM credit_notes cn WHERE cn.invoiceId = i.id AND cn.deletedAt IS NULL
            AND LOWER(COALESCE(cn.status, '')) NOT IN ('cancelled', 'annule')), 0))), 0) AS remaining
      FROM invoices i
      WHERE i.clientId = ? AND UPPER(i.status) IN ('UNPAID', 'PARTIALLY_PAID', 'PENDING', 'PARTIAL', 'SENT', 'OVERDUE') AND i.deletedAt IS NULL${buildTenantFilter(activeTenantId, 'i').sql}
    `).get(id, ...tf.params) as { count: number; remaining: number } | undefined;

    if (unpaid && unpaid.count > 0) {
      const amount = Math.round(unpaid.remaining).toLocaleString('fr-FR').replace(/[\u00a0\u202f]/g, ' ');
      return {
        success: false,
        error: `Impossible de supprimer ce client : ${unpaid.count} facture${plural(unpaid.count)} impayée${plural(unpaid.count)} en cours (reste à payer : ${amount} FCFA). Soldez d'abord ${unpaid.count > 1 ? 'ces factures' : 'cette facture'}, ou désactivez le client.`
      };
    }

    // Filtre d'organisation ajouté à la mise à jour (audit 24/12) : la sélection était filtrée, pas l'écriture.
    db.prepare(`UPDATE clients SET deletedAt = datetime('now'), status = 'inactive' WHERE id = ?${tf.sql}`).run(id, ...tf.params);
    logAudit('DELETE', 'client', id, `Client supprimé: ${client.name}`, session.userId, session.name || session.username || null, activeTenantId);
    
    return { success: true, data: true };
  } catch (error) {
    console.error('[Action deleteClient] Error:', error);
    return { success: false, error: 'Failed to delete client' };
  }
}
