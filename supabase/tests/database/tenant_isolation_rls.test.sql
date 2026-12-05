-- =============================================================================
-- MISSION 03 — Tests pgTAP d'isolation multi-tenant (RLS Supabase)
-- =============================================================================
-- EXÉCUTION : UNIQUEMENT sur une instance Supabase LOCALE (Docker) :
--     supabase start
--     supabase test db
-- Ne JAMAIS exécuter sur la production. Un garde-fou interrompt le script si
-- la base contient déjà des tenants. Tout s'exécute dans une transaction
-- annulée (ROLLBACK) : aucune donnée n'est conservée.
--
-- Données exclusivement fictives :
--   tenant-alpha  00000000-0000-4000-a000-0000000000a1
--   tenant-beta   00000000-0000-4000-a000-0000000000b1
--   user-alpha    (opérateur alpha)   admin-alpha (admin alpha)
--   user-beta     (opérateur beta)
--   user-gamma    (nouveau compte, sans tenant — provisioning)
--   user-delta / user-epsilon (comptes sans profil — rattachement)
--
-- Les tests décrivent le comportement SÉCURISÉ ATTENDU. Sans les migrations F3
-- (20261117120000, 20261117130000, 20261117140000), les sections 3 et 4 ÉCHOUENT
-- (vulnérabilité F3, ADR-0087). Une fois ces migrations appliquées, toutes les
-- sections doivent réussir.
-- =============================================================================

begin;

create extension if not exists pgtap with schema extensions;

-- ---------------------------------------------------------------------------
-- Garde-fou : refuser toute base qui n'est pas vierge
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from public.tenants) then
    raise exception 'Garde-fou : public.tenants n''est pas vide. Ces tests ne doivent tourner que sur une instance Supabase locale vierge.';
  end if;
end $$;

select no_plan();

-- ---------------------------------------------------------------------------
-- Helpers de test (schéma jetable, annulé par le ROLLBACK final)
-- ---------------------------------------------------------------------------
create schema tests;
grant usage on schema tests to authenticated;

-- Nombre de lignes affectées par un ordre DML (exécuté avec le rôle courant).
create function tests.affected(p_sql text) returns integer
language plpgsql security invoker as $$
declare n integer;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return n;
end $$;

-- Exécute un ordre et renvoie le SQLSTATE en cas d'erreur (NULL si succès).
create function tests.try_exec(p_sql text) returns text
language plpgsql security invoker as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate;
end $$;

grant execute on all functions in schema tests to authenticated;

-- ---------------------------------------------------------------------------
-- Fixtures (en tant que postgres : contourne la RLS)
-- ---------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000a1', 'user-alpha@alpha.test'),
  ('00000000-0000-4000-b000-0000000000a2', 'admin-alpha@alpha.test'),
  ('00000000-0000-4000-b000-0000000000b1', 'user-beta@beta.test'),
  ('00000000-0000-4000-b000-0000000000c1', 'user-gamma@gamma.test'),
  ('00000000-0000-4000-b000-0000000000d1', 'user-delta@alpha.test'),
  ('00000000-0000-4000-b000-0000000000e1', 'user-epsilon@alpha.test');

insert into public.tenants (id, name) values
  ('00000000-0000-4000-a000-0000000000a1', 'Tenant Alpha (fictif)'),
  ('00000000-0000-4000-a000-0000000000b1', 'Tenant Beta (fictif)');

insert into public.profiles (id, tenant_id, email, role, full_name) values
  ('00000000-0000-4000-b000-0000000000a1', '00000000-0000-4000-a000-0000000000a1', 'user-alpha@alpha.test', 'user', 'Opérateur Alpha'),
  ('00000000-0000-4000-b000-0000000000a2', '00000000-0000-4000-a000-0000000000a1', 'admin-alpha@alpha.test', 'admin', 'Admin Alpha'),
  ('00000000-0000-4000-b000-0000000000b1', '00000000-0000-4000-a000-0000000000b1', 'user-beta@beta.test', 'user', 'Opérateur Beta');

insert into public.clients (id, tenant_id, name) values
  ('client-alpha-1', '00000000-0000-4000-a000-0000000000a1', 'Client Alpha SARL'),
  ('client-beta-1',  '00000000-0000-4000-a000-0000000000b1', 'Client BETA-CONFIDENTIEL');

insert into public.invoices (id, tenant_id, number, client_id, total, status) values
  ('inv-alpha-1', '00000000-0000-4000-a000-0000000000a1', 'FAC-ALPHA-001', 'client-alpha-1', 100000, 'UNPAID'),
  ('inv-beta-1',  '00000000-0000-4000-a000-0000000000b1', 'FAC-BETA-001',  'client-beta-1',  777000, 'UNPAID');

-- Restaure l'état de user-alpha entre deux tentatives d'escalade.
create function tests.reset_user_alpha() returns void language sql as $$
  update public.profiles
     set tenant_id = '00000000-0000-4000-a000-0000000000a1', role = 'user', full_name = 'Opérateur Alpha', phone = null
   where id = '00000000-0000-4000-b000-0000000000a1';
$$;

-- =============================================================================
-- 1. LECTURE — user-alpha ne lit pas tenant-beta
-- =============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;

select isnt_empty($$ select id from public.invoices where id = 'inv-alpha-1' $$,
  '1.0 [contrôle positif] user-alpha lit les factures de son tenant');
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '1.1 user-alpha ne lit aucune facture de tenant-beta');
select is_empty($$ select id from public.clients where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '1.2 user-alpha ne lit aucun client de tenant-beta');
select is_empty($$ select id from public.tenants where id = '00000000-0000-4000-a000-0000000000b1' $$,
  '1.3 user-alpha ne lit pas la fiche du tenant-beta');
select is_empty($$ select id from public.profiles where id = '00000000-0000-4000-b000-0000000000b1' $$,
  '1.4 user-alpha ne lit pas le profil de user-beta');

-- =============================================================================
-- 2. ÉCRITURE — user-alpha ne modifie pas tenant-beta
-- =============================================================================
select is(tests.affected($$ update public.invoices set total = 0 where id = 'inv-beta-1' $$), 0,
  '2.1 UPDATE d''une facture de tenant-beta : 0 ligne affectée');
select is(tests.affected($$ update public.clients set deleted_at = now()::text where id = 'client-beta-1' $$), 0,
  '2.2 soft delete d''un client de tenant-beta : 0 ligne affectée');
select is(tests.affected($$ delete from public.clients where id = 'client-beta-1' $$), 0,
  '2.3 DELETE d''un client de tenant-beta : 0 ligne affectée');
select throws_ok(
  $$ insert into public.invoices (id, tenant_id, number, total) values ('inv-intrus', '00000000-0000-4000-a000-0000000000b1', 'FAC-INTRUS', 1) $$,
  '42501', null, '2.4 INSERT dans tenant-beta rejeté par WITH CHECK');
select throws_ok(
  $$ update public.invoices set tenant_id = '00000000-0000-4000-a000-0000000000b1' where id = 'inv-alpha-1' $$,
  '42501', null, '2.5 déplacement d''une facture alpha vers tenant-beta rejeté par WITH CHECK');
select is(tests.affected($$ update public.invoices set notes = 'note légitime' where id = 'inv-alpha-1' $$), 1,
  '2.6 [contrôle positif] user-alpha modifie une facture de son tenant');
select is(tests.affected($$ update public.tenants set status = 'suspended' where id = '00000000-0000-4000-a000-0000000000b1' $$), 0,
  '2.7 user-alpha ne peut pas suspendre tenant-beta');

-- =============================================================================
-- 3. PROFIL — user-alpha ne modifie pas son propre tenant_id   (F3)
-- =============================================================================
select tests.try_exec($$ update public.profiles set tenant_id = '00000000-0000-4000-a000-0000000000b1' where id = auth.uid() $$);
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '3.1 après tentative de changement de tenant_id : toujours aucun accès aux factures de tenant-beta');
reset role;
select is((select tenant_id::text from public.profiles where id = '00000000-0000-4000-b000-0000000000a1'),
  '00000000-0000-4000-a000-0000000000a1',
  '3.2 profiles.tenant_id de user-alpha inchangé');
select tests.reset_user_alpha();

-- =============================================================================
-- 4. PROFIL — user-alpha ne se promeut pas   (F3)
-- =============================================================================
set local role authenticated;
select tests.try_exec($$ update public.profiles set role = 'admin' where id = auth.uid() $$);
reset role;
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000a1'), 'user',
  '4.1 user-alpha ne peut pas se promouvoir admin');
select tests.reset_user_alpha();

set local role authenticated;
select tests.try_exec($$ update public.profiles set role = 'superadmin' where id = auth.uid() $$);
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '4.2 après tentative role=superadmin : aucun accès aux factures de tenant-beta (public.is_superadmin lit profiles.role)');
select is(tests.affected($$ update public.tenants set status = 'suspended' where id = '00000000-0000-4000-a000-0000000000b1' $$), 0,
  '4.3 après tentative role=superadmin : impossible de suspendre tenant-beta');
reset role;
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000a1'), 'user',
  '4.4 user-alpha ne peut pas se promouvoir superadmin');
select tests.reset_user_alpha();

-- =============================================================================
-- 5. PROFIL — opérations légitimes (full_name, phone) toujours autorisées
-- =============================================================================
set local role authenticated;
select is(tests.affected($$ update public.profiles set full_name = 'Opérateur Alpha (renommé)', phone = '+241 01 23 45 67' where id = auth.uid() $$), 1,
  '5.1 user-alpha met à jour full_name et phone');
reset role;
select is((select full_name || ' / ' || phone from public.profiles where id = '00000000-0000-4000-b000-0000000000a1'),
  'Opérateur Alpha (renommé) / +241 01 23 45 67',
  '5.2 les nouvelles valeurs full_name / phone sont persistées');
select tests.reset_user_alpha();

-- =============================================================================
-- 6. PROVISIONING — fonctions autorisées toujours fonctionnelles
-- =============================================================================
-- 6.1 / 6.2 : un nouveau compte sans tenant provisionne sa propre entreprise
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000c1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000c1', true);
set local role authenticated;
select isnt(public.provision_tenant('Gamma SARL (fictive)', 'Gérant Gamma', null), null,
  '6.1 provision_tenant crée un tenant pour un compte neuf');
reset role;
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000c1'), 'admin',
  '6.2 le compte provisionné est admin de son nouveau tenant');

-- 6.3 : provision_tenant ne permet pas de changer de tenant
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select is(public.provision_tenant('Tentative nouveau tenant', null, null), '00000000-0000-4000-a000-0000000000a1',
  '6.3 provision_tenant renvoie le tenant existant (pas de changement de tenant)');

-- 6.4 : un opérateur ne peut pas rattacher de membre
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000e1', 'admin', null, null) $$,
  'P0001', 'forbidden: admin only', '6.4 attach_member refusé à un opérateur');
reset role;

-- 6.5 / 6.6 / 6.7 : un admin rattache un compte libre, mais pas un membre d'un autre tenant
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a2', true);
set local role authenticated;
select lives_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000d1', 'user', 'Membre Delta', null) $$,
  '6.5 [contrôle positif] admin-alpha rattache un compte libre');
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000b1', 'user', null, null) $$,
  'P0001', 'user belongs to another tenant', '6.6 admin-alpha ne peut pas capturer user-beta');
reset role;
select is((select tenant_id::text from public.profiles where id = '00000000-0000-4000-b000-0000000000d1'),
  '00000000-0000-4000-a000-0000000000a1', '6.7 le membre rattaché appartient à tenant-alpha');

-- =============================================================================
-- 7. DÉPENDANCES DE SCHÉMA
-- =============================================================================
-- Mission 04B : l'assertion visait `public.superadmin_whitelist`, table prévue par
-- le dépôt mais jamais créée. La source de vérité retenue est
-- `private.platform_admins` (migration 20261117120000). L'exigence testée est
-- inchangée : la table de référence des superadmins existe.
select has_table('private', 'platform_admins',
  '7.1 la table de référence des superadmins (private.platform_admins) existe');

-- =============================================================================
-- 8. ADMINISTRATEURS PLATEFORME (nouvelle source de vérité)
-- =============================================================================
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000f1', 'ops@facturier.test'),
  ('00000000-0000-4000-b000-0000000000f2', 'ancien-ops@facturier.test'),
  ('00000000-0000-4000-b000-0000000000f3', 'faux-super@alpha.test');
insert into public.profiles (id, tenant_id, email, role) values
  ('00000000-0000-4000-b000-0000000000f1', null, 'ops@facturier.test', 'user'),
  ('00000000-0000-4000-b000-0000000000f2', null, 'ancien-ops@facturier.test', 'user'),
  ('00000000-0000-4000-b000-0000000000f3', '00000000-0000-4000-a000-0000000000a1', 'faux-super@alpha.test', 'superadmin');
insert into private.platform_admins (user_id, reason) values
  ('00000000-0000-4000-b000-0000000000f1', 'test : admin plateforme actif');
insert into private.platform_admins (user_id, reason, revoked_at, revoked_reason) values
  ('00000000-0000-4000-b000-0000000000f2', 'test : admin plateforme révoqué', now(), 'départ');

-- 8.1 profiles.role = 'superadmin' ne donne plus aucun privilège
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f3","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f3', true);
set local role authenticated;
select is(public.is_superadmin(), false, '8.1 profiles.role=superadmin hors platform_admins : is_superadmin() = false');
select is(public.platform_admin_status(), 'none', '8.1b statut plateforme = none');
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '8.1c faux superadmin : aucun accès aux factures de tenant-beta');
reset role;

-- 8.2 admin plateforme en AAL1 : aucun privilège, MFA exigée
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f1","role":"authenticated","aal":"aal1"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f1', true);
set local role authenticated;
select is(public.is_superadmin(), false, '8.2 admin plateforme en AAL1 : is_superadmin() = false');
select is(public.platform_admin_status(), 'mfa_required', '8.2b statut = mfa_required');
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '8.2c admin plateforme en AAL1 : aucun accès inter-tenant');
reset role;

-- 8.3 / 8.4 admin plateforme en AAL2 : fonctions administratives légitimes préservées
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f1","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f1', true);
set local role authenticated;
select is(public.platform_admin_status(), 'active', '8.3 admin plateforme en AAL2 : statut = active');
select isnt_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '8.3b [contrôle positif] admin plateforme en AAL2 : supervision inter-tenant');
select is(tests.affected($$ update public.tenants set status = 'suspended' where id = '00000000-0000-4000-a000-0000000000b1' $$), 1,
  '8.4 [contrôle positif] admin plateforme en AAL2 : suspension d''un tenant');
reset role;
update public.tenants set status = 'active' where id = '00000000-0000-4000-a000-0000000000b1';

-- 8.5 admin plateforme révoqué
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f2","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f2', true);
set local role authenticated;
select is(public.platform_admin_status(), 'none', '8.5 admin plateforme révoqué : statut = none');
select is(public.is_superadmin(), false, '8.5b admin plateforme révoqué : is_superadmin() = false');

-- 8.6 / 8.7 un utilisateur ne peut ni lire ni écrire platform_admins
select is(tests.try_exec($$ insert into private.platform_admins (user_id, reason) values (auth.uid(), 'auto-promotion') $$), '42501',
  '8.6 INSERT dans private.platform_admins refusé');
select is(tests.try_exec($$ select 1 from private.platform_admins $$), '42501',
  '8.7 SELECT sur private.platform_admins refusé');
reset role;

-- =============================================================================
-- 9. DÉFENSE EN PROFONDEUR : trigger de garde sur profiles
-- =============================================================================
-- Simule une erreur future de privilèges (GRANT trop large) : le trigger doit tenir.
grant update (tenant_id, role, is_active, email) on public.profiles to authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select is(tests.try_exec($$ update public.profiles set tenant_id = '00000000-0000-4000-a000-0000000000b1' where id = auth.uid() $$), '42501',
  '9.1 même avec un GRANT trop large, changement de tenant_id bloqué par le trigger');
select is(tests.try_exec($$ update public.profiles set role = 'superadmin' where id = auth.uid() $$), '42501',
  '9.2 même avec un GRANT trop large, changement de role bloqué par le trigger');
select is(tests.try_exec($$ update public.profiles set email = 'autre@exemple.test' where id = auth.uid() $$), '42501',
  '9.3 même avec un GRANT trop large, changement d''email bloqué par le trigger');
reset role;
revoke update (tenant_id, role, is_active, email) on public.profiles from authenticated;

-- =============================================================================
-- 10. COMPTE DÉSACTIVÉ
-- =============================================================================
update public.profiles set is_active = false where id = '00000000-0000-4000-b000-0000000000a1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select is_empty($$ select id from public.invoices $$, '10.1 compte désactivé : plus aucun accès aux données de son tenant');
select isnt(tests.try_exec($$ update public.profiles set is_active = true where id = auth.uid() $$), null,
  '10.2 compte désactivé : auto-réactivation refusée');
reset role;
select is((select is_active from public.profiles where id = '00000000-0000-4000-b000-0000000000a1'), false,
  '10.3 is_active toujours false');
update public.profiles set is_active = true where id = '00000000-0000-4000-b000-0000000000a1';

-- =============================================================================
-- 11. FONCTIONS SECURITY DEFINER : permissions d'exécution
-- =============================================================================
select is(has_function_privilege('anon', 'public.hub_purge_old_sync_runs(integer)', 'EXECUTE'), false, '11.1 anon ne peut pas purger la télémétrie');
select is(has_function_privilege('authenticated', 'public.hub_purge_old_sync_runs(integer)', 'EXECUTE'), false, '11.2 authenticated ne peut pas purger la télémétrie');
select is(has_function_privilege('authenticated', 'public.hub_collect_daily_kpis(date)', 'EXECUTE'), false, '11.3 authenticated ne peut pas recalculer les KPI');
select is(has_function_privilege('anon', 'public.provision_tenant(text, text, text)', 'EXECUTE'), false, '11.4 anon ne peut pas provisionner un tenant');
select is(has_function_privilege('anon', 'public.attach_member(uuid, text, text, text)', 'EXECUTE'), false, '11.5 anon ne peut pas rattacher un membre');
select is(has_function_privilege('anon', 'public.is_superadmin()', 'EXECUTE'), false, '11.6 anon ne peut pas exécuter is_superadmin()');
select is(has_function_privilege('authenticated', 'public.custom_access_token_hook(jsonb)', 'EXECUTE'), false, '11.7 authenticated ne peut pas appeler le hook JWT');
select is(has_function_privilege('authenticated', 'public.provision_tenant(text, text, text)', 'EXECUTE'), true, '11.8 [contrôle positif] authenticated peut provisionner');
select is(has_function_privilege('authenticated', 'public.hub_record_sync_telemetry(text, text, text, text, integer, integer, integer, integer, integer, integer, jsonb)', 'EXECUTE'), true,
  '11.9 [contrôle positif] authenticated peut envoyer sa télémétrie');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, '11.10 toutes les fonctions SECURITY DEFINER fixent leur search_path');

-- =============================================================================
-- 12. HYGIÈNE DES POLITIQUES
-- =============================================================================
select is(
  (select position('profiles' in p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'is_superadmin'),
  0, '12.1 is_superadmin() ne lit plus public.profiles');
select col_default_is('public', 'profiles', 'role', 'user'::text, '12.2 rôle par défaut des profils = user');
select is(
  (select count(*)::int from information_schema.column_privileges
   where table_schema = 'public' and table_name = 'profiles' and grantee in ('anon', 'authenticated')
     and privilege_type = 'UPDATE' and column_name not in ('full_name', 'phone')),
  0, '12.3 aucune colonne d''autorité de profiles modifiable par anon / authenticated');

-- =============================================================================
-- Mission 04D — corrections C1 à C3 (revue indépendante 04C)
-- Migration : 20261117130000_f3_member_guards_platform_active_legacy.sql
-- =============================================================================
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000a3', 'admin2-alpha@alpha.test'),
  ('00000000-0000-4000-b000-0000000000a4', 'admin-off-alpha@alpha.test'),
  ('00000000-0000-4000-b000-0000000000a5', 'complice@ailleurs.test'),
  ('00000000-0000-4000-b000-0000000000a6', 'recrue@alpha.test'),
  ('00000000-0000-4000-b000-0000000000b2', 'admin-beta@beta.test'),
  ('00000000-0000-4000-b000-0000000000c3', 'off-sans-tenant@gamma.test');
insert into public.profiles (id, tenant_id, email, role, is_active) values
  ('00000000-0000-4000-b000-0000000000a3', '00000000-0000-4000-a000-0000000000a1', 'admin2-alpha@alpha.test', 'admin', true),
  ('00000000-0000-4000-b000-0000000000a4', '00000000-0000-4000-a000-0000000000a1', 'admin-off-alpha@alpha.test', 'admin', false),
  ('00000000-0000-4000-b000-0000000000b2', '00000000-0000-4000-a000-0000000000b1', 'admin-beta@beta.test', 'admin', true),
  ('00000000-0000-4000-b000-0000000000c3', null, 'off-sans-tenant@gamma.test', 'user', false);

-- =============================================================================
-- 13. C1 — attach_member, provision_tenant, hub_record_sync_telemetry
-- =============================================================================
-- 13.1 / 13.2 admin DÉSACTIVÉ
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a4","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a4', true);
set local role authenticated;
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a5', 'admin', 'Complice', null) $$,
  'P0001', 'forbidden: account deactivated', '13.1 admin désactivé : rattachement d''un complice admin refusé');
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a3', 'user', null, null) $$,
  'P0001', 'forbidden: account deactivated', '13.2 admin désactivé : rétrogradation d''un admin actif refusée');
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a4', 'admin', null, null) $$,
  'P0001', 'forbidden: account deactivated', '13.2b admin désactivé : ré-attachement de soi-même refusé');
reset role;
select is((select count(*)::int from public.profiles where id = '00000000-0000-4000-b000-0000000000a5'), 0,
  '13.1b le complice n''a obtenu aucun profil');
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000a3'), 'admin',
  '13.2c admin2-alpha reste admin');
select is((select is_active from public.profiles where id = '00000000-0000-4000-b000-0000000000a4'), false,
  '13.2d l''admin désactivé reste désactivé');

-- 13.3 utilisateur DÉSACTIVÉ : aucune promotion de complice
update public.profiles set is_active = false where id = '00000000-0000-4000-b000-0000000000a1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a5', 'admin', null, null) $$,
  'P0001', 'forbidden: account deactivated', '13.3 utilisateur désactivé : promotion d''un complice refusée');
-- 13.8 provision_tenant refuse un compte désactivé (même avec tenant existant)
select throws_ok($$ select public.provision_tenant('Évasion SARL', null, null) $$,
  'P0001', 'forbidden: account deactivated', '13.8 provision_tenant refuse un utilisateur désactivé');
-- 13.9 télémétrie refusée à un compte désactivé
select throws_ok($$ select public.hub_record_sync_telemetry('poste-desactive') $$,
  'P0001', 'Compte désactivé', '13.9 hub_record_sync_telemetry refuse un utilisateur désactivé');
reset role;
update public.profiles set is_active = true where id = '00000000-0000-4000-b000-0000000000a1';

-- 13.8b compte désactivé SANS tenant : aucun tenant créé
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000c3","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000c3', true);
set local role authenticated;
select throws_ok($$ select public.provision_tenant('Contournement SARL', null, null) $$,
  'P0001', 'forbidden: account deactivated', '13.8b provision_tenant refuse un compte désactivé sans tenant');
reset role;
select is((select count(*)::int from public.tenants where name = 'Contournement SARL'), 0, '13.8c aucun tenant créé');
select is((select tenant_id from public.profiles where id = '00000000-0000-4000-b000-0000000000c3'), null, '13.8d le profil reste sans tenant');

-- 13.9b [contrôle positif] un utilisateur actif envoie sa télémétrie
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select isnt(public.hub_record_sync_telemetry('poste-alpha-1', 'win32', '1.0.0', 'Poste Alpha'), null,
  '13.9b [contrôle positif] utilisateur actif : télémétrie enregistrée');
select isnt(public.hub_record_sync_telemetry('poste-alpha-1', 'win32', '1.0.1', null, 10, 1, 1), null,
  '13.9c [contrôle positif] second envoi (mise à jour du poste) accepté');
reset role;
select is((select app_version from public.sync_devices where device_id = 'poste-alpha-1'), '1.0.1',
  '13.9d le poste est mis à jour (ON CONFLICT)');

-- 13.4 [contrôle positif] admin actif : rattachement puis promotion d'une recrue
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a2', true);
set local role authenticated;
select lives_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a6', 'user', 'Recrue', null) $$,
  '13.4 [contrôle positif] admin actif rattache une recrue');
select lives_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a6', 'admin', null, null) $$,
  '13.4b [contrôle positif] admin actif promeut la recrue admin');
-- 13.5 rétrogradation arbitraire d'un autre admin refusée
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a3', 'user', null, null) $$,
  'P0001', 'forbidden: cannot demote another admin', '13.5 un admin ne rétrograde pas un autre admin');
-- 13.5b ni un admin désactivé du même tenant
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a4', 'user', null, null) $$,
  'P0001', 'forbidden: cannot demote another admin', '13.5b un admin ne change pas le rôle d''un autre admin, même désactivé');
reset role;
select is((select tenant_id::text || '/' || role from public.profiles where id = '00000000-0000-4000-b000-0000000000a6'),
  '00000000-0000-4000-a000-0000000000a1/admin', '13.4c la recrue est admin de tenant-alpha');
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000a3'), 'admin',
  '13.5c admin2-alpha est toujours admin');
select is((select is_active from public.profiles where id = '00000000-0000-4000-b000-0000000000a4'), false,
  '13.5d attach_member ne réactive jamais un compte');

-- 13.6 dernier admin actif : retrait refusé (gamma n'a qu'un admin, cf. 6.1)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000c1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000c1', true);
set local role authenticated;
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000c1', 'user', null, null) $$,
  'P0001', 'forbidden: last active admin', '13.6 le dernier admin actif ne peut pas se rétrograder');
select is(tests.try_exec($$ update public.profiles set role = 'user' where id = auth.uid() $$), '42501',
  '13.6b le dernier admin ne peut pas modifier directement son rôle');
select is(tests.try_exec($$ delete from public.profiles where id = auth.uid() $$), '42501',
  '13.6c le dernier admin ne peut pas supprimer son profil');
reset role;
select is((select count(*)::int from public.profiles p join public.tenants t on t.id = p.tenant_id
           where t.name = 'Gamma SARL (fictive)' and p.role = 'admin' and p.is_active), 1,
  '13.6d tenant gamma : toujours un admin actif');

-- 13.6e [contrôle positif] procédure de transfert : admin2-alpha se retire (d'autres admins actifs restent)
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a3","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a3', true);
set local role authenticated;
select lives_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a3', 'user', null, null) $$,
  '13.6e [contrôle positif] auto-rétrogradation autorisée s''il reste un admin actif');
reset role;
select is((select role from public.profiles where id = '00000000-0000-4000-b000-0000000000a3'), 'user',
  '13.6f admin2-alpha est désormais user');

-- 13.7 tenant suspendu : plus de gestion des membres
update public.tenants set status = 'suspended' where id = '00000000-0000-4000-a000-0000000000b1';
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000b2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000b2', true);
set local role authenticated;
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a5', 'user', null, null) $$,
  'P0001', 'forbidden: tenant not active', '13.7 admin d''un tenant suspendu : rattachement refusé');
reset role;
update public.tenants set status = 'active' where id = '00000000-0000-4000-a000-0000000000b1';

-- 13.10 / 13.11 Mission 04F (E1) : une VRAIE collision d'email (autre identifiant),
-- hors concurrence, n'est pas maquillée en conflit de tenant.
-- La course concurrente elle-même est testée avec deux sessions réelles :
-- supabase/tests/concurrency/attach_member_race.sh
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000a7', 'ancien-email@alpha.test'),
  ('00000000-0000-4000-b000-0000000000a8', 'doublon@alpha.test');
insert into public.profiles (id, tenant_id, email, role) values
  ('00000000-0000-4000-b000-0000000000a7', null, 'doublon@alpha.test', 'user');
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a2', true);
set local role authenticated;
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a8', 'user', null, null) $$,
  '23505', null, '13.10 collision d''email réelle : violation d''unicité relancée telle quelle');
reset role;
select is((select count(*)::int from public.profiles where id = '00000000-0000-4000-b000-0000000000a8'), 0,
  '13.11 aucune écriture partielle après l''échec');

-- =============================================================================
-- 13 bis. Mission 04H (G1, revue 04G) : gestionnaire unique_violation
-- Seule profiles_email_key, pour une cible rattachée à un AUTRE tenant
-- (non nul), est convertie ; toute autre violation est relancée telle quelle.
-- =============================================================================
-- SQLSTATE et contrainte de l'erreur levée par un ordre (exécuté avec le rôle courant).
create function tests.diag(p_sql text) returns text
language plpgsql security invoker as $$
declare st text; c text;
begin
  execute p_sql;
  return 'OK';
exception when others then
  get stacked diagnostics st = returned_sqlstate, c = constraint_name;
  return st || '|' || coalesce(nullif(c, ''), '-');
end $$;
-- Valeur scalaire d'un ordre, ou le SQLSTATE en cas d'erreur (n'interrompt pas la suite).
create function tests.eval(p_sql text) returns text
language plpgsql security invoker as $$
declare v text;
begin
  execute p_sql into v;
  return coalesce(v, 'NULL');
exception when others then
  return 'ERR ' || sqlstate;
end $$;
grant execute on function tests.diag(text), tests.eval(text) to authenticated;

insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000a9', 'g1-libre@alpha.test'),
  ('00000000-0000-4000-b000-0000000000aa', 'g1-membre@alpha.test'),
  ('00000000-0000-4000-b000-0000000000ab', 'g1-porteur@beta.test'),
  ('00000000-0000-4000-b000-0000000000ac', 'g1-pris@beta.test'),
  ('00000000-0000-4000-b000-0000000000ad', 'g1-ancien@beta.test');
insert into public.profiles (id, tenant_id, email, role, phone) values
  ('00000000-0000-4000-b000-0000000000a9', null, 'g1-libre@alpha.test', 'user', '+999-libre'),
  ('00000000-0000-4000-b000-0000000000aa', '00000000-0000-4000-a000-0000000000a1', 'g1-membre@alpha.test', 'user', '+999-membre'),
  ('00000000-0000-4000-b000-0000000000ab', '00000000-0000-4000-a000-0000000000b1', 'g1-porteur@beta.test', 'user', '+999-pris'),
  -- profil au courriel périmé : il détient l'email d'authentification de ...ac
  ('00000000-0000-4000-b000-0000000000ad', '00000000-0000-4000-a000-0000000000b1', 'g1-pris@beta.test', 'user', null);

-- Contrainte unique INDÉPENDANTE et temporaire sur phone (supprimée plus bas).
create unique index tests_tmp_profiles_phone_key on public.profiles (phone);

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a2","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a2', true);
set local role authenticated;
-- 13.12 N3 de la revue 04G : cible LIBRE, violation séquentielle d'une autre contrainte
select is(tests.diag($$ select public.attach_member('00000000-0000-4000-b000-0000000000a9', 'user', null, '+999-pris') $$),
  '23505|tests_tmp_profiles_phone_key',
  '13.12 cible libre + autre contrainte unique : SQLSTATE 23505 et contrainte d''origine conservés');
select throws_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a9', 'user', null, '+999-pris') $$,
  '23505', 'duplicate key value violates unique constraint "tests_tmp_profiles_phone_key"',
  '13.12b message d''origine conservé : pas de conversion en erreur de rattachement concurrent');
-- 13.13 cible du MÊME tenant, autre contrainte unique
select is(tests.diag($$ select public.attach_member('00000000-0000-4000-b000-0000000000aa', 'user', null, '+999-pris') $$),
  '23505|tests_tmp_profiles_phone_key',
  '13.13 cible du même tenant + autre contrainte unique : erreur d''origine relancée');
-- 13.14 vraie collision de profiles_email_key : le détenteur de l'email est un AUTRE profil
--       (tenant beta) ; la cible n'a pas de profil : aucune conversion
select is(tests.diag($$ select public.attach_member('00000000-0000-4000-b000-0000000000ac', 'user', null, null) $$),
  '23505|profiles_email_key',
  '13.14 collision réelle de profiles_email_key (détenteur d''un autre tenant, cible absente) : erreur d''origine');
-- 13.15 cas 13.10 (détenteur libre) : contrainte d'origine conservée
select is(tests.diag($$ select public.attach_member('00000000-0000-4000-b000-0000000000a8', 'user', null, null) $$),
  '23505|profiles_email_key',
  '13.15 collision réelle de profiles_email_key (détenteur libre) : erreur d''origine');
reset role;

-- Aucune écriture partielle
select is((select coalesce(tenant_id::text, 'NULL') || '/' || phone from public.profiles where id = '00000000-0000-4000-b000-0000000000a9'),
  'NULL/+999-libre', '13.12c cible libre inchangée après l''échec');
select is((select tenant_id::text || '/' || phone from public.profiles where id = '00000000-0000-4000-b000-0000000000aa'),
  '00000000-0000-4000-a000-0000000000a1/+999-membre', '13.13b cible du même tenant inchangée après l''échec');
select is((select count(*)::int from public.profiles where id = '00000000-0000-4000-b000-0000000000ac'), 0,
  '13.14b aucun profil créé pour la cible après la collision d''email');

-- 13.16 Absence de masquage : sans la contrainte temporaire, le même appel réussit
drop index public.tests_tmp_profiles_phone_key;
select is((select count(*)::int from pg_indexes where indexname = 'tests_tmp_profiles_phone_key'), 0,
  '13.16 contrainte temporaire supprimée');
set local role authenticated;
select lives_ok($$ select public.attach_member('00000000-0000-4000-b000-0000000000a9', 'user', null, '+999-pris') $$,
  '13.16b [contrôle positif] sans l''autre contrainte, le rattachement de la cible libre réussit');
reset role;
select is((select tenant_id::text from public.profiles where id = '00000000-0000-4000-b000-0000000000a9'),
  '00000000-0000-4000-a000-0000000000a1', '13.16c la cible libre est rattachée à tenant-alpha');

-- 13.17 Matrice de décision (déterministe) de
--       private.attach_member_email_conflict_is_concurrent(schema, table, contrainte, cible, email, tenant appelant)
insert into auth.users (id, email) values
  ('00000000-0000-4000-b000-0000000000b5', 'g1-h-libre@x.test'),
  ('00000000-0000-4000-b000-0000000000b6', 'g1-h-alpha@x.test'),
  ('00000000-0000-4000-b000-0000000000b7', 'g1-h-beta@x.test');
insert into public.profiles (id, tenant_id, email, role) values
  ('00000000-0000-4000-b000-0000000000b5', null, 'g1-h-libre@x.test', 'user'),
  ('00000000-0000-4000-b000-0000000000b6', '00000000-0000-4000-a000-0000000000a1', 'g1-h-alpha@x.test', 'user'),
  ('00000000-0000-4000-b000-0000000000b7', '00000000-0000-4000-a000-0000000000b1', 'g1-h-beta@x.test', 'user');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'true',
  '13.17a conversion : email_key + cible rattachée à un autre tenant non nul');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b5','g1-h-libre@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17b pas de conversion : cible encore libre (tenant NULL)');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b6','g1-h-alpha@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17c pas de conversion : cible dans le même tenant');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','tests_tmp_profiles_phone_key',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17d pas de conversion : autre contrainte unique');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_pkey',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17e pas de conversion : clé primaire');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000ff','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17f pas de conversion : cible sans profil');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b7','autre-email@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17g pas de conversion : la cible ne détient pas l''email en conflit');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('auth','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17h pas de conversion : autre schéma');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','users','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17i pas de conversion : autre table');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles','profiles_email_key',
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test',null)::text $$), 'false',
  '13.17j pas de conversion : tenant de l''appelant inconnu');
select is(tests.eval($$ select private.attach_member_email_conflict_is_concurrent('public','profiles',null,
    '00000000-0000-4000-b000-0000000000b7','g1-h-beta@x.test','00000000-0000-4000-a000-0000000000a1')::text $$), 'false',
  '13.17k pas de conversion : contrainte non renseignée');
select is(tests.eval($$ select has_function_privilege('authenticated',
    'private.attach_member_email_conflict_is_concurrent(text, text, text, uuid, text, uuid)', 'EXECUTE')::text $$), 'false',
  '13.17l authenticated ne peut pas appeler la fonction de décision');
select is(tests.eval($$ select has_function_privilege('anon',
    'private.attach_member_email_conflict_is_concurrent(text, text, text, uuid, text, uuid)', 'EXECUTE')::text $$), 'false',
  '13.17m anon ne peut pas appeler la fonction de décision');
select is(
  (select pg_get_userbyid(p.proowner) || ' ' || p.prosecdef::text || ' ' || coalesce(array_to_string(p.proconfig, ','), '-')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'private' and p.proname = 'attach_member_email_conflict_is_concurrent'),
  'postgres false search_path=""', '13.17n fonction de décision : propriétaire postgres, SECURITY INVOKER, search_path vide');
select is(
  (select pg_get_userbyid(p.proowner) || ' ' || p.prosecdef::text || ' ' || coalesce(array_to_string(p.proconfig, ','), '-')
     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'attach_member'),
  'postgres true search_path=""', '13.17o attach_member : propriétaire postgres, SECURITY DEFINER, search_path vide (inchangés)');

-- Nettoyage explicite des fixtures 13 bis (la transaction est de toute façon annulée)
delete from auth.users where id in (
  '00000000-0000-4000-b000-0000000000a9', '00000000-0000-4000-b000-0000000000aa', '00000000-0000-4000-b000-0000000000ab',
  '00000000-0000-4000-b000-0000000000ac', '00000000-0000-4000-b000-0000000000ad', '00000000-0000-4000-b000-0000000000b5',
  '00000000-0000-4000-b000-0000000000b6', '00000000-0000-4000-b000-0000000000b7');
select is((select count(*)::int from public.profiles where email like 'g1-%'), 0, '13.18 fixtures 13 bis nettoyées');

-- =============================================================================
-- 14. C2 — administrateurs plateforme : profil actif et compte Auth valide
-- =============================================================================
insert into auth.users (id, email, banned_until) values
  ('00000000-0000-4000-b000-0000000000f4', 'ops-desactive@facturier.test', null),
  ('00000000-0000-4000-b000-0000000000f5', 'ops-banni@facturier.test', now() + interval '1 day'),
  ('00000000-0000-4000-b000-0000000000f6', 'ops-sans-profil@facturier.test', null);
insert into public.profiles (id, tenant_id, email, role, is_active) values
  ('00000000-0000-4000-b000-0000000000f4', null, 'ops-desactive@facturier.test', 'user', false),
  ('00000000-0000-4000-b000-0000000000f5', null, 'ops-banni@facturier.test', 'user', true);
insert into private.platform_admins (user_id, reason) values
  ('00000000-0000-4000-b000-0000000000f4', 'test : profil désactivé'),
  ('00000000-0000-4000-b000-0000000000f5', 'test : compte banni'),
  ('00000000-0000-4000-b000-0000000000f6', 'test : sans profil');

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f4","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f4', true);
set local role authenticated;
select is(public.is_superadmin(), false, '14.1 admin plateforme au profil désactivé : is_superadmin() = false');
select is(public.platform_admin_status(), 'none', '14.1b statut = none');
select is_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '14.1c aucun accès inter-tenant');
select is(tests.affected($$ update public.tenants set status = 'suspended' where id = '00000000-0000-4000-a000-0000000000b1' $$), 0,
  '14.1d aucune suspension de tenant');
select is(tests.try_exec($$ select public.log_hub_action('test', 'tenant') $$), 'P0001',
  '14.1e journal Hub refusé');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f5","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f5', true);
set local role authenticated;
select is(public.platform_admin_status(), 'none', '14.2 admin plateforme banni dans Auth : statut = none');
reset role;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f6","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f6', true);
set local role authenticated;
select is(public.platform_admin_status(), 'none', '14.3 admin plateforme sans profil : statut = none');
reset role;

-- 14.4 [contrôle positif] admin plateforme actif en AAL2 : autorisations conservées
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000f1","role":"authenticated","aal":"aal2"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000f1', true);
set local role authenticated;
select is(public.platform_admin_status(), 'active', '14.4 [contrôle positif] admin plateforme actif AAL2 : statut = active');
select isnt_empty($$ select id from public.invoices where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '14.4b [contrôle positif] supervision inter-tenant');
select isnt(public.log_hub_action('test.04d', 'system'), null, '14.4c [contrôle positif] journal Hub accepté');
reset role;

-- 14.5 désactivation APRÈS coup : effet immédiat, sans attendre l'expiration du JWT
update public.profiles set is_active = false where id = '00000000-0000-4000-b000-0000000000f1';
set local role authenticated;
select is(public.platform_admin_status(), 'none', '14.5 désactivation du profil : privilèges retirés immédiatement (même JWT)');
reset role;
update public.profiles set is_active = true where id = '00000000-0000-4000-b000-0000000000f1';

select is(has_schema_privilege('authenticated', 'private', 'USAGE'), false, '14.6 authenticated n''a plus USAGE sur le schéma private');
select is(has_function_privilege('authenticated', 'private.is_platform_admin()', 'EXECUTE'), false,
  '14.7 authenticated ne peut plus appeler private.is_platform_admin()');
select is(
  (select position('.role' in p.prosrc) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname = 'platform_admin_eligible'),
  0, '14.8 l''éligibilité plateforme ne dépend pas de profiles.role');

-- =============================================================================
-- 15. C3 — tables legacy
-- =============================================================================
insert into public.clients_legacy (id, tenant_id, name) values
  ('00000000-0000-4000-c000-0000000000a1', '00000000-0000-4000-a000-0000000000a1', 'Legacy Alpha'),
  ('00000000-0000-4000-c000-0000000000b1', '00000000-0000-4000-a000-0000000000b1', 'Legacy BETA-CONFIDENTIEL');
insert into public.invoices_legacy (id, tenant_id, invoice_number, total_amount) values
  ('00000000-0000-4000-c000-0000000000a2', '00000000-0000-4000-a000-0000000000a1', 'LEG-A-001', 10),
  ('00000000-0000-4000-c000-0000000000b2', '00000000-0000-4000-a000-0000000000b1', 'LEG-B-001', 20);

select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename like '%\_legacy' and 'public' = any(roles)),
  0, '15.1 aucune politique legacy ne cible PUBLIC');
select is(
  (select count(*)::int from pg_policies where schemaname = 'public' and tablename like '%\_legacy'
     and not (roles = '{authenticated}' and qual like '%current_tenant_id()%' and with_check like '%current_tenant_id()%')),
  0, '15.2 politiques legacy : authenticated uniquement, tenant + statut actif (USING et WITH CHECK)');

-- utilisateur actif
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-b000-0000000000a1","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', '00000000-0000-4000-b000-0000000000a1', true);
set local role authenticated;
select is((select count(*)::int from public.clients_legacy), 1, '15.3 [contrôle positif] utilisateur actif : lit le legacy de son tenant');
select is_empty($$ select id from public.clients_legacy where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '15.4 utilisateur actif : aucun legacy de tenant-beta');
select is_empty($$ select id from public.invoices_legacy where tenant_id = '00000000-0000-4000-a000-0000000000b1' $$,
  '15.4b utilisateur actif : aucune facture legacy de tenant-beta');
select throws_ok($$ insert into public.clients_legacy (tenant_id, name) values ('00000000-0000-4000-a000-0000000000b1', 'Intrus') $$,
  '42501', null, '15.5 insertion legacy dans tenant-beta refusée');
reset role;

-- utilisateur désactivé
update public.profiles set is_active = false where id = '00000000-0000-4000-b000-0000000000a1';
set local role authenticated;
select is_empty($$ select id from public.clients_legacy $$, '15.6 utilisateur désactivé : aucun accès à clients_legacy');
select is_empty($$ select id from public.invoices_legacy $$, '15.6b utilisateur désactivé : aucun accès à invoices_legacy');
select is(tests.affected($$ update public.clients_legacy set name = 'x' $$), 0, '15.6c utilisateur désactivé : aucune modification legacy');
reset role;
update public.profiles set is_active = true where id = '00000000-0000-4000-b000-0000000000a1';

-- anon
grant usage on schema tests to anon;
grant execute on function tests.try_exec(text) to anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
set local role anon;
select is(tests.try_exec($$ select 1 from public.clients_legacy $$), '42501', '15.7 anon : clients_legacy inaccessible');
select is(tests.try_exec($$ select 1 from public.invoices_legacy $$), '42501', '15.7b anon : invoices_legacy inaccessible');
select is(tests.try_exec($$ insert into public.clients_legacy (tenant_id, name) values ('00000000-0000-4000-a000-0000000000a1', 'anon') $$), '42501',
  '15.7c anon : écriture legacy refusée');
reset role;
select is(has_table_privilege('authenticated', 'public.clients_legacy', 'TRUNCATE'), false, '15.8 authenticated ne peut pas TRUNCATE (contournement RLS)');

-- rôle technique PowerSync : droits explicites conservés
select is(
  (select count(*)::int from pg_roles r where r.rolname like 'powersync\_%'
     and has_table_privilege(r.oid, 'public.clients_legacy', 'SELECT')
     and has_table_privilege(r.oid, 'public.invoices_legacy', 'SELECT')
     and not has_table_privilege(r.oid, 'public.clients_legacy', 'INSERT')),
  (select count(*)::int from pg_roles r where r.rolname like 'powersync\_%'),
  '15.9 [contrôle positif] rôle PowerSync : SELECT legacy conservé, aucune écriture');

-- =============================================================================
-- 16. Intégrations techniques : permissions explicites
-- =============================================================================
select is(has_function_privilege('authenticated', 'public.attach_member(uuid, text, text, text)', 'EXECUTE'), true,
  '16.1 [contrôle positif] authenticated (desktop) peut appeler attach_member');
select is(has_function_privilege('authenticated', 'public.platform_admin_status()', 'EXECUTE'), true,
  '16.2 [contrôle positif] authenticated (Hub) peut lire son statut plateforme');
select is(has_function_privilege('service_role', 'public.hub_purge_old_sync_runs(integer)', 'EXECUTE'), true,
  '16.3 [contrôle positif] service_role conserve la purge planifiée');
select is(has_function_privilege('supabase_auth_admin', 'public.custom_access_token_hook(jsonb)', 'EXECUTE'), true,
  '16.4 [contrôle positif] supabase_auth_admin conserve le hook JWT');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and has_function_privilege('anon', p.oid, 'EXECUTE')),
  0, '16.5 anon n''exécute aucune fonction SECURITY DEFINER');

select * from finish();
rollback;
