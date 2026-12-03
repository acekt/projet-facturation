/**
 * OUTIL D'AUDIT — Mission 08, lot 1A : module Clients (W10 à W14).
 * Attendus tirés des règles documentées : AGENTS.md (isolation par tenant, suppression logique),
 * ADR-0029 (création et modification : admin et user ; suppression : admin seul ; blocage si factures impayées),
 * PROJECT_BRIEF §6 (le rôle superadmin est refusé sur le desktop).
 * Un test en échec = une anomalie à documenter, jamais à corriger pendant l'audit.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import db from '@/lib/db';
import { getClients, getClientById, createClient, updateClient, deleteClient } from '@/app/actions/client.actions';
import { ACTORS, MARKER_B, TENANT_A, actAs, count, insertInvoiceFixture, recordEvidence, seedBaseline } from '../harness/fixtures';

const LOT = 'lot-1a-clients';
const CLIENT_B1 = 'audit08-client-b1';
const valid = (name: string, extra: Record<string, unknown> = {}) => ({ name, phone: '+241 01 02 03 04', email: null, ...extra });
const clientsNamed = (name: string, tenant: string) =>
  count(`SELECT COUNT(*) AS c FROM clients WHERE name = ? AND tenant_id = ? AND deletedAt IS NULL`, name, tenant);

describe('Lot 1A — Clients', () => {
  beforeAll(async () => {
    await seedBaseline();
  });

  it('C-01 création nominale par un admin : écrite dans son organisation, tracée', async () => {
    await actAs(ACTORS.adminA);
    const r = await createClient(valid('Client C01 (fictif)', { email: 'c01@audit08.test', nif: 'NIF-C01', rccm: 'RCCM-C01', address: 'Libreville' }));
    const row = r.success ? (db.prepare('SELECT tenant_id, created_by, nif, rccm, status FROM clients WHERE id = ?').get(r.data.id) as Record<string, unknown>) : null;
    const audits = r.success ? count(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ? AND action = 'CREATE'`, r.data.id) : 0;
    recordEvidence(LOT, 'C-01', { r, row, audits });
    expect(r.success).toBe(true);
    expect(row).toMatchObject({ tenant_id: TENANT_A, created_by: ACTORS.adminA.id, nif: 'NIF-C01', rccm: 'RCCM-C01', status: 'active' });
    expect(audits).toBe(1);
  });

  it('C-02 création par un user autorisée (ADR-0029)', async () => {
    await actAs(ACTORS.userA);
    const r = await createClient(valid('Client C02 (fictif)'));
    recordEvidence(LOT, 'C-02', r);
    expect(r.success).toBe(true);
  });

  it('C-03 champs manquants ou invalides : refus, aucune écriture', async () => {
    await actAs(ACTORS.adminA);
    const before = count('SELECT COUNT(*) AS c FROM clients');
    const cases = {
      nomVide: await createClient(valid('')),
      telephoneVide: await createClient({ name: 'Client C03a', phone: '' }),
      telephoneInvalide: await createClient(valid('Client C03b', { phone: 'abc' })),
      emailInvalide: await createClient(valid('Client C03c', { email: 'pas-un-email' })),
      nom256: await createClient(valid('N'.repeat(256))),
    };
    const after = count('SELECT COUNT(*) AS c FROM clients');
    recordEvidence(LOT, 'C-03', { cases: Object.fromEntries(Object.entries(cases).map(([k, v]) => [k, v.success ? 'ACCEPTÉ' : v.error])), before, after });
    for (const v of Object.values(cases)) expect(v.success).toBe(false);
    expect(after).toBe(before);
  });

  it('C-04 doublons dans la même organisation (casse, espaces, e-mail) : refus', async () => {
    await actAs(ACTORS.adminA);
    const nomVariante = await createClient(valid('  client a1 (FICTIF)  '));
    const emailVariante = await createClient(valid('Client C04 autre nom', { email: 'CLIENT-A1@AUDIT08.TEST' }));
    recordEvidence(LOT, 'C-04', { nomVariante, emailVariante });
    expect(nomVariante.success).toBe(false);
    expect(emailVariante.success).toBe(false);
  });

  it('C-05 même nom et même e-mail dans une autre organisation : autorisés (unicité par organisation)', async () => {
    await actAs(ACTORS.adminB);
    const r = await createClient(valid('Client A1 (fictif)', { email: 'client-a1@audit08.test' }));
    recordEvidence(LOT, 'C-05', r);
    expect(r.success).toBe(true);
    expect(clientsNamed('Client A1 (fictif)', TENANT_A)).toBe(1);
  });

  it('C-06 double soumission simultanée : un seul client créé', async () => {
    await actAs(ACTORS.userA);
    const [a, b] = await Promise.all([createClient(valid('Client C06 (fictif)')), createClient(valid('Client C06 (fictif)'))]);
    const n = clientsNamed('Client C06 (fictif)', TENANT_A);
    recordEvidence(LOT, 'C-06', { a: a.success, b: b.success, bError: b.success ? null : b.error, rows: n });
    expect(n).toBe(1);
  });

  it('C-07 modification nominale par un user', async () => {
    await actAs(ACTORS.userA);
    const r = await updateClient('audit08-client-a1', { name: 'Client A1 (fictif)', phone: '+241 09 09 09 09', address: 'Port-Gentil' });
    const row = db.prepare('SELECT phone, address FROM clients WHERE id = ?').get('audit08-client-a1');
    recordEvidence(LOT, 'C-07', { r, row });
    expect(r.success).toBe(true);
    expect(row).toEqual({ phone: '+241 09 09 09 09', address: 'Port-Gentil' });
  });

  it('C-08 renommer un client avec le nom d’un autre client de la même organisation : refusé, comme à la création', async () => {
    await actAs(ACTORS.adminA);
    const target = await createClient(valid('Client C08 (fictif)'));
    const r = target.success ? await updateClient(target.data.id, { name: 'client a1 (fictif)' }) : target;
    const n = count(`SELECT COUNT(*) AS c FROM clients WHERE lower(trim(name)) = 'client a1 (fictif)' AND tenant_id = ? AND deletedAt IS NULL`, TENANT_A);
    recordEvidence(LOT, 'C-08', { r, homonymesActifs: n });
    expect(r.success).toBe(false);
    expect(n).toBe(1);
  });

  it('C-09 lecture, modification et suppression du client d’une autre organisation : impossibles', async () => {
    await actAs(ACTORS.adminA);
    const lu = await getClientById(CLIENT_B1);
    const modifie = await updateClient(CLIENT_B1, { name: 'Piraté par A', phone: '+241 00 00 00 00' });
    const supprime = await deleteClient(CLIENT_B1);
    const rowB = db.prepare('SELECT name, deletedAt FROM clients WHERE id = ?').get(CLIENT_B1);
    const listeA = await getClients();
    const fuite = listeA.success ? listeA.data.some((c) => String(c.name).includes(MARKER_B)) : false;
    recordEvidence(LOT, 'C-09', { lu: lu.success, modifie, supprime, rowB, fuite });
    expect(lu.success).toBe(false);
    expect(modifie.success).toBe(false);
    expect(supprime.success).toBe(false);
    expect(rowB).toEqual({ name: `Client B1 ${MARKER_B}`, deletedAt: null });
    expect(fuite).toBe(false);
  });

  it('C-10 suppression par un user : refusée (ADR-0029)', async () => {
    await actAs(ACTORS.userA);
    const r = await deleteClient('audit08-client-a1');
    recordEvidence(LOT, 'C-10', r);
    expect(r.success).toBe(false);
    expect(count(`SELECT COUNT(*) AS c FROM clients WHERE id = 'audit08-client-a1' AND deletedAt IS NULL`)).toBe(1);
  });

  it('C-11 suppression bloquée par une facture impayée ou partiellement payée, permise si la facture est payée', async () => {
    await actAs(ACTORS.adminA);
    const results: Record<string, unknown> = {};
    for (const status of ['UNPAID', 'PARTIALLY_PAID', 'paid']) {
      const c = await createClient(valid(`Client C11 ${status} (fictif)`));
      if (!c.success) throw new Error(c.error);
      insertInvoiceFixture({ id: `audit08-inv-c11-${status}`, clientId: c.data.id, clientName: c.data.name, tenantId: TENANT_A, status, total: 118000, createdBy: ACTORS.adminA.id });
      const r = await deleteClient(c.data.id);
      results[status] = { success: r.success, error: r.success ? null : r.error };
    }
    recordEvidence(LOT, 'C-11', results);
    expect(results).toMatchObject({ UNPAID: { success: false }, PARTIALLY_PAID: { success: false }, paid: { success: true } });
  });

  it('C-12 suppression logique : la ligne reste, disparaît des listes, est tracée ; le nom redevient disponible', async () => {
    await actAs(ACTORS.adminA);
    const c = await createClient(valid('Client C12 (fictif)'));
    if (!c.success) throw new Error(c.error);
    const del = await deleteClient(c.data.id);
    const row = db.prepare('SELECT deletedAt, status FROM clients WHERE id = ?').get(c.data.id) as { deletedAt: string | null; status: string };
    const liste = await getClients();
    const visible = liste.success && liste.data.some((x) => x.id === c.data.id);
    const audit = count(`SELECT COUNT(*) AS c FROM audit_logs WHERE entityId = ? AND action = 'DELETE'`, c.data.id);
    const modifApresSuppression = await updateClient(c.data.id, { name: 'Client C12 ressuscité' });
    const recree = await createClient(valid('Client C12 (fictif)'));
    recordEvidence(LOT, 'C-12', { del, row, visible, audit, modifApresSuppression, recree: recree.success });
    expect(del.success).toBe(true);
    expect(row.deletedAt).not.toBeNull();
    expect(row.status).toBe('inactive');
    expect(visible).toBe(false);
    expect(audit).toBe(1);
    expect(modifApresSuppression.success).toBe(false);
    expect(recree.success).toBe(true);
  });

  it('C-13 sessions refusées : anonyme, expirée, rôle superadmin', async () => {
    await actAs(null);
    const anonyme = await createClient(valid('Client C13a'));
    await actAs(ACTORS.adminA, { exp: Date.now() - 1000 });
    const expiree = await getClients();
    await actAs(ACTORS.adminA, { role: 'superadmin' });
    const superadmin = await createClient(valid('Client C13b'));
    recordEvidence(LOT, 'C-13', { anonyme, expiree: expiree.success ? `ACCEPTÉE (${expiree.data.length} clients)` : expiree.error, superadmin });
    expect(anonyme.success).toBe(false);
    expect(expiree.success).toBe(false);
    expect(superadmin.success).toBe(false);
  });

  it('C-14 constat : désactivation d’un client et effet sur la liste (W13)', async () => {
    await actAs(ACTORS.adminA);
    const c = await createClient(valid('Client C14 (fictif)'));
    if (!c.success) throw new Error(c.error);
    const r = await updateClient(c.data.id, { name: 'Client C14 (fictif)', status: 'inactive' });
    const liste = await getClients();
    const visible = liste.success && liste.data.find((x) => x.id === c.data.id);
    recordEvidence(LOT, 'C-14', { r: r.success, visibleDansGetClients: Boolean(visible), status: visible ? (visible as { status?: string }).status : null });
    expect(r.success).toBe(true);
  });

  it('C-16 modification partielle : les champs non transmis sont conservés (pas d’effacement silencieux)', async () => {
    await actAs(ACTORS.userA);
    const c = await createClient(valid('Client C16 (fictif)', { email: 'c16@audit08.test', address: 'Franceville', nif: 'NIF-C16', rccm: 'RCCM-C16' }));
    if (!c.success) throw new Error(c.error);
    const avant = db.prepare('SELECT phone, email, address, nif, rccm FROM clients WHERE id = ?').get(c.data.id);
    const r = await updateClient(c.data.id, { name: 'Client C16 renommé (fictif)' });
    const apres = db.prepare('SELECT phone, email, address, nif, rccm FROM clients WHERE id = ?').get(c.data.id);
    recordEvidence(LOT, 'C-16', { r: r.success, avant, apres });
    expect(r.success).toBe(true);
    expect(apres).toEqual(avant);
  });

  it('C-15 constat : contenu non échappé stocké tel quel (rendu à vérifier en phase 5)', async () => {
    await actAs(ACTORS.adminA);
    const r = await createClient(valid('<img src=x onerror=alert(1)> Client C15'));
    recordEvidence(LOT, 'C-15', { accepte: r.success, nomStocke: r.success ? r.data.name : null });
    expect(r.success).toBe(true);
  });
});
