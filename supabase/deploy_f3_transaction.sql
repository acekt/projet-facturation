-- =============================================================================
-- M2 — Déploiement de F3 dans l'environnement Supabase, en UNE transaction
-- =============================================================================
-- Fichier de DÉPLOIEMENT MANUEL, hors de supabase/migrations : il n'est jamais lu
-- par `supabase db push`, qu'il ne faut PAS utiliser (dérive dépôt / environnement,
-- ADR-0087 : des migrations historiques jamais appliquées seraient rejouées).
--
-- Contenu, dans l'ordre :
--   0. identification de la cible ;
--   1. contrôle des prérequis (toute absence annule la transaction) ;
--   2. les trois migrations F3, recopiées SANS modification :
--        20261117120000_f3_platform_admins_profiles_lockdown.sql
--          sha256 8c2343534fd3a7113e8936d2ed28cae415910e6a96f6d7cfa3d94a108a6f5aac
--        20261117130000_f3_member_guards_platform_active_legacy.sql
--          sha256 b92b1546f080048c432425a3789baadf930fa7b26e042a3e33bf3519a93cc949
--        20261117140000_f3_attach_member_target_lock.sql
--          sha256 f94cf01f469c1092a502b0c04fcdf6801f132905ab7ce540d8271e6fef708499
--   3. contrôles après application (toute garantie manquante annule la transaction) ;
--   4. relecture nominative (administrateurs plateforme amorcés, organisations sans
--      administrateur actif), à lire AVANT de valider.
--
-- Le fichier se termine SANS COMMIT : la transaction reste ouverte.
--
-- Utilisation recommandée (psql, session interactive) :
--   1. sauvegarde de la base (et test de restauration) faite et datée ;
--   2. psql "<chaîne de connexion de la base, mode session>"
--   3. \set ON_ERROR_STOP on
--   4. \i supabase/deploy_f3_transaction.sql
--   5. relire la section 4 ; si tout est conforme :  COMMIT;   sinon :  ROLLBACK;
--   6. déployer le Web Hub de la même branche immédiatement après le COMMIT.
-- Répétition à blanc possible : même procédure, terminer par ROLLBACK.
--
-- Ne pas utiliser l'éditeur SQL du tableau de bord : il ne permet pas de relire les
-- résultats dans la transaction ouverte avant de décider COMMIT ou ROLLBACK.
-- Aucun secret dans ce fichier. Généré le 2026-12-07 depuis la branche
-- integration/patrimoine-2026-11.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 0. Identification de la cible (à vérifier : bonne base, bon projet)
-- ---------------------------------------------------------------------------
select now() as horodatage, current_database() as base, current_user as utilisateur,
       version() as version_postgres,
       (select count(*) from public.tenants) as organisations,
       (select count(*) from public.profiles) as profils;

-- ---------------------------------------------------------------------------
-- 1. Prérequis : objets que les migrations F3 supposent présents
-- ---------------------------------------------------------------------------
do $pre$
declare
  manquants text[] := '{}';
  f record;
begin
  for f in
    select * from (values
      ('public.provision_tenant(text,text,text)', 'text'),
      ('public.attach_member(uuid,text,text,text)', 'void'),
      ('public.hub_record_sync_telemetry(text,text,text,text,integer,integer,integer,integer,integer,integer,jsonb)', 'uuid'),
      ('public.log_hub_action(text,text,text,uuid,text,jsonb,text,text)', null),
      ('public.hub_purge_old_sync_runs(integer)', null),
      ('public.hub_collect_daily_kpis(date)', null),
      ('public.custom_access_token_hook(jsonb)', null),
      ('public.rls_auto_enable()', null),
      ('public.current_tenant_id()', 'text'),
      ('public.is_superadmin()', 'boolean'),
      ('public.is_superadmin_aal2()', 'boolean'),
      ('public.handle_new_user()', 'trigger')
    ) as t(signature, retour)
  loop
    if to_regprocedure(f.signature) is null then
      manquants := manquants || ('fonction ' || f.signature);
    elsif f.retour is not null
      and pg_get_function_result(to_regprocedure(f.signature)) <> f.retour then
      manquants := manquants || ('type de retour de ' || f.signature || ' : '
        || pg_get_function_result(to_regprocedure(f.signature)) || ' au lieu de ' || f.retour);
    end if;
  end loop;

  if to_regclass('public.clients_legacy') is null then manquants := manquants || 'table public.clients_legacy'::text; end if;
  if to_regclass('public.invoices_legacy') is null then manquants := manquants || 'table public.invoices_legacy'::text; end if;
  if to_regclass('public.sync_devices') is null then manquants := manquants || 'table public.sync_devices'::text; end if;
  if to_regclass('public.sync_runs') is null then manquants := manquants || 'table public.sync_runs'::text; end if;

  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'tenants' and column_name = 'status') then
    manquants := manquants || 'colonne public.tenants.status'::text;
  end if;
  if (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'profiles'
        and column_name in ('id', 'tenant_id', 'email', 'role', 'full_name', 'phone', 'is_active')) <> 7 then
    manquants := manquants || 'colonnes de public.profiles (id, tenant_id, email, role, full_name, phone, is_active)'::text;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'profiles_email_key'
                 and conrelid = 'public.profiles'::regclass) then
    manquants := manquants || 'contrainte public.profiles_email_key'::text;
  end if;
  if not exists (select 1 from pg_constraint c
                 where c.conrelid = 'public.sync_devices'::regclass and c.contype in ('p', 'u')
                   and (select array_agg(a.attname::text order by a.attname)
                        from unnest(c.conkey) k join pg_attribute a
                          on a.attrelid = c.conrelid and a.attnum = k) = array['device_id', 'tenant_id']) then
    manquants := manquants || 'clé unique (device_id, tenant_id) sur public.sync_devices'::text;
  end if;

  if cardinality(manquants) > 0 then
    raise exception 'F3 : prérequis absents, rien n''a été appliqué : %', array_to_string(manquants, ' ; ');
  end if;
  if to_regclass('private.platform_admins') is not null then
    raise notice 'F3 : private.platform_admins existe déjà (migration idempotente, application répétée).';
  end if;
  raise notice 'F3 : prérequis présents.';
end
$pre$;

-- ===========================================================================
-- 2. 20261117120000_f3_platform_admins_profiles_lockdown.sql (sha256 8c2343534fd3a7113e8936d2ed28cae415910e6a96f6d7cfa3d94a108a6f5aac)
-- ===========================================================================
-- =============================================================================
-- F3 — Source de vérité superadmin, verrouillage de public.profiles,
--      durcissement des fonctions SECURITY DEFINER
-- =============================================================================
-- Rédigée contre le schéma RÉEL de l'environnement de référence (export
-- schema-only PostgreSQL 17.11 du 2026-11-17), et non contre les migrations
-- historiques du dépôt, qui divergent de cet environnement (schéma `private`
-- et `20261028_schema_hardening.sql` jamais appliqués).
--
-- Constats reproduits à l'exécution AVANT cette migration (instance locale) :
--   * un utilisateur authentifié modifie son propre profiles.tenant_id et obtient
--     lecture / écriture / suppression sur les 11 tables métier d'un autre tenant ;
--   * un profil 'admin' (rôle par défaut créé par handle_new_user) qui bascule de
--     tenant peut ensuite rattacher des complices admin via attach_member ;
--   * un compte désactivé conserve son accès RLS et peut se réactiver lui-même ;
--   * anon exécute toutes les fonctions SECURITY DEFINER, dont
--     hub_purge_old_sync_runs (suppression de la télémétrie sans authentification).
-- Constat NON reproduit : l'auto-promotion via profiles.role était déjà bloquée
-- par le WITH CHECK de profiles_update_self en place dans l'environnement.
--
-- Idempotente. Ne supprime aucune donnée. Ne modifie aucune migration existante.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Schéma privé (non exposé par PostgREST)
-- ---------------------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Administrateurs plateforme : nouvelle source de vérité superadmin
-- ---------------------------------------------------------------------------
create table if not exists private.platform_admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  granted_by uuid references auth.users (id) on delete set null,
  granted_at timestamptz not null default now(),
  reason     text not null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  revoked_reason text,
  constraint platform_admins_revocation_consistent
    check ((revoked_at is null) = (revoked_reason is null))
);
alter table private.platform_admins enable row level security;
-- Aucune politique : ni anon ni authenticated n'y accèdent, même avec un GRANT accidentel.
revoke all on table private.platform_admins from public, anon, authenticated;
grant select, insert, update on table private.platform_admins to service_role;

-- Amorçage : reprise des superadmins existants (profiles.role).
-- ⚠ La liste doit être revue AVANT validation (voir la procédure de déploiement).
do $$
declare r record;
begin
  for r in
    select p.id, p.email, p.role from public.profiles p
    where lower(coalesce(p.role, '')) in ('superadmin', 'super_admin')
  loop
    insert into private.platform_admins (user_id, reason)
    values (r.id, 'bootstrap F3 depuis profiles.role=' || r.role)
    on conflict (user_id) do nothing;
    raise notice 'platform_admins : amorçage de % (%)', r.email, r.id;
  end loop;
end $$;

-- Vrai si l'appelant est administrateur plateforme actif ET authentifié en AAL2.
create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
           select 1 from private.platform_admins pa
           where pa.user_id = (select auth.uid()) and pa.revoked_at is null
         )
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;
revoke all on function private.is_platform_admin() from public, anon;
grant execute on function private.is_platform_admin() to authenticated, service_role;

-- Statut lisible par le Hub : 'none' | 'mfa_required' | 'active'.
create or replace function public.platform_admin_status()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when not exists (
      select 1 from private.platform_admins pa
      where pa.user_id = (select auth.uid()) and pa.revoked_at is null
    ) then 'none'
    when coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then 'mfa_required'
    else 'active'
  end;
$$;
revoke all on function public.platform_admin_status() from public, anon;
grant execute on function public.platform_admin_status() to authenticated, service_role;

-- public.is_superadmin() est conservée (signature identique) pour que les ~20
-- politiques existantes basculent d'un coup sur la nouvelle source de vérité.
-- Elle NE LIT PLUS profiles.role.
create or replace function public.is_superadmin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin();
$$;
revoke all on function public.is_superadmin() from public, anon;
grant execute on function public.is_superadmin() to authenticated, service_role;

create or replace function public.is_superadmin_aal2()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.is_platform_admin();
$$;
revoke all on function public.is_superadmin_aal2() from public, anon;
grant execute on function public.is_superadmin_aal2() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Contexte tenant : un compte désactivé ne voit plus rien
-- ---------------------------------------------------------------------------
create or replace function public.current_tenant_id()
returns text
language sql stable security definer
set search_path = ''
as $$
  select p.tenant_id::text
  from public.profiles p
  where p.id = (select auth.uid()) and p.is_active;
$$;
revoke all on function public.current_tenant_id() from public, anon;
grant execute on function public.current_tenant_id() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 4. Verrouillage de public.profiles
-- ---------------------------------------------------------------------------
-- 4.1 Privilèges : lecture + mise à jour limitée à (full_name, phone).
revoke all on table public.profiles from anon;
revoke insert, update, delete, truncate, references, trigger on table public.profiles from authenticated;
grant select on table public.profiles to authenticated;
grant update (full_name, phone) on table public.profiles to authenticated;

-- 4.2 Défense en profondeur : aucune modification des colonnes d'autorité par
--     un rôle applicatif, quels que soient les privilèges futurs.
--     Les fonctions SECURITY DEFINER (provision_tenant, attach_member) et
--     service_role restent autorisées.
create or replace function private.guard_profile_authority_columns()
returns trigger
language plpgsql security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and (
       new.id        is distinct from old.id
    or new.tenant_id is distinct from old.tenant_id
    or new.role      is distinct from old.role
    or new.is_active is distinct from old.is_active
    or new.email     is distinct from old.email
  ) then
    raise exception 'profiles : modification d''une colonne protégée interdite (tenant_id, role, is_active, email)'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_profile_authority_columns() from public, anon, authenticated;

drop trigger if exists trg_00_guard_profile_authority on public.profiles;
create trigger trg_00_guard_profile_authority
  before update on public.profiles
  for each row execute function private.guard_profile_authority_columns();

-- 4.3 Politique de mise à jour personnelle simplifiée : la protection des
--     colonnes repose désormais sur les privilèges de colonne et le trigger.
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- 4.4 Le rôle par défaut n'est plus 'admin'.
alter table public.profiles alter column role set default 'user';

-- ---------------------------------------------------------------------------
-- 5. handle_new_user : plus de rôle 'admin' implicite, search_path maîtrisé
--    (provision_tenant et attach_member fixent le rôle explicitement)
-- ---------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, role)
  values (new.id, new.email, 'user')
  on conflict (id) do nothing;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 6. Permissions d'exécution des autres fonctions SECURITY DEFINER
--    (Supabase accorde EXECUTE à anon par défaut : révocations explicites)
-- ---------------------------------------------------------------------------
-- Appelées par un utilisateur authentifié (desktop / Hub)
revoke all on function public.provision_tenant(text, text, text) from public, anon;
grant execute on function public.provision_tenant(text, text, text) to authenticated, service_role;
revoke all on function public.attach_member(uuid, text, text, text) from public, anon;
grant execute on function public.attach_member(uuid, text, text, text) to authenticated, service_role;
revoke all on function public.hub_record_sync_telemetry(text, text, text, text, integer, integer, integer, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.hub_record_sync_telemetry(text, text, text, text, integer, integer, integer, integer, integer, integer, jsonb) to authenticated, service_role;
revoke all on function public.log_hub_action(text, text, text, uuid, text, jsonb, text, text) from public, anon;
grant execute on function public.log_hub_action(text, text, text, uuid, text, jsonb, text, text) to authenticated, service_role;

-- Tâches planifiées (pg_cron, exécutées par le propriétaire) : plus aucun accès applicatif
revoke all on function public.hub_purge_old_sync_runs(integer) from public, anon, authenticated;
grant execute on function public.hub_purge_old_sync_runs(integer) to service_role;
revoke all on function public.hub_collect_daily_kpis(date) from public, anon, authenticated;
grant execute on function public.hub_collect_daily_kpis(date) to service_role;

-- Hook d'authentification : réservé à Supabase Auth
revoke all on function public.custom_access_token_hook(jsonb) from public, anon, authenticated;
grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;

-- Déclencheur d'événement interne
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- ===========================================================================
-- 2. 20261117130000_f3_member_guards_platform_active_legacy.sql (sha256 b92b1546f080048c432425a3789baadf930fa7b26e042a3e33bf3519a93cc949)
-- ===========================================================================
-- =============================================================================
-- F3 (suite) — Corrections C1, C2, C3 issues de la revue indépendante 04C
-- =============================================================================
-- Complète 20261117120000_f3_platform_admins_profiles_lockdown.sql, qui n'est pas
-- modifiée. À appliquer APRÈS elle, dans la même fenêtre de déploiement.
--
-- Constats reproduits sur l'instance locale après 20261117120000 :
--   C1  un admin désactivé appelle attach_member : il rattache un complice admin
--       (accès complet au tenant) et rétrograde les admins actifs ;
--       provision_tenant et hub_record_sync_telemetry ignorent is_active.
--   C2  private.is_platform_admin() ignore profiles.is_active : un administrateur
--       plateforme désactivé conserve l'accès inter-tenant en appel direct.
--   C3  les politiques de clients_legacy / invoices_legacy s'appliquent à PUBLIC
--       et ne vérifient pas is_active.
--
-- Règles métier retenues (documentées dans ADR-0087) :
--   R1  Seul un admin ACTIF, rattaché à un tenant ACTIF ('active' ou 'trial'),
--       peut rattacher un membre ou changer un rôle.
--   R2  Un admin ne peut pas rétrograder un AUTRE admin du tenant.
--   R3  Un admin peut se rétrograder lui-même seulement s'il reste au moins un
--       autre admin actif (procédure de transfert : promouvoir, puis se retirer).
--   R4  attach_member ne modifie jamais is_active (ni activation ni réactivation).
--   R5  Toute autre modification d'autorité (désactivation, retrait du dernier
--       admin, changement de tenant) relève de service_role (Hub, journalisé).
--
-- Idempotente. Ne supprime aucune donnée ni aucune table. Ne touche pas aux
-- droits du rôle PowerSync.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- C2. Administrateur plateforme : ligne active + profil actif + compte Auth
--     valide (non supprimé, non banni) ; AAL2 exigé pour les privilèges.
-- ---------------------------------------------------------------------------
-- Éligibilité sans condition AAL (utilisée par is_platform_admin et par le statut).
create or replace function private.platform_admin_eligible()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
     and exists (
           select 1
           from private.platform_admins pa
           join public.profiles p on p.id = pa.user_id
           join auth.users u on u.id = pa.user_id
           where pa.user_id = (select auth.uid())
             and pa.revoked_at is null
             and p.is_active
             and u.deleted_at is null
             and (u.banned_until is null or u.banned_until <= now())
         );
$$;
revoke all on function private.platform_admin_eligible() from public, anon, authenticated;
grant execute on function private.platform_admin_eligible() to service_role;

create or replace function private.is_platform_admin()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select private.platform_admin_eligible()
     and coalesce((select auth.jwt()) ->> 'aal', 'aal1') = 'aal2';
$$;
-- Revue 04C : l'accès direct par authenticated n'est pas nécessaire (is_superadmin()
-- s'exécute en tant que propriétaire).
revoke all on function private.is_platform_admin() from public, anon, authenticated;
grant execute on function private.is_platform_admin() to service_role;
revoke usage on schema private from authenticated;

create or replace function public.platform_admin_status()
returns text
language sql stable security definer
set search_path = ''
as $$
  select case
    when not private.platform_admin_eligible() then 'none'
    when coalesce((select auth.jwt()) ->> 'aal', 'aal1') <> 'aal2' then 'mfa_required'
    else 'active'
  end;
$$;
revoke all on function public.platform_admin_status() from public, anon;
grant execute on function public.platform_admin_status() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- C1. attach_member : appelant actif, admin, tenant actif ; règles R2 à R4
-- ---------------------------------------------------------------------------
create or replace function public.attach_member(
  p_user_id uuid,
  p_role text default 'user',
  p_full_name text default null,
  p_phone text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_caller_active boolean;
  v_tenant uuid;
  v_tenant_status text;
  v_target_found boolean;
  v_target_tenant uuid;
  v_target_role text;
  v_email text;
  v_role text := case when lower(coalesce(p_role, '')) = 'admin' then 'admin' else 'user' end;
  v_other_admins integer;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select lower(p.role), p.is_active, p.tenant_id
    into v_caller_role, v_caller_active, v_tenant
    from public.profiles p where p.id = v_uid;
  if not found then raise exception 'forbidden: no profile'; end if;
  if v_caller_active is distinct from true then raise exception 'forbidden: account deactivated'; end if;
  if v_caller_role is distinct from 'admin' or v_tenant is null then
    raise exception 'forbidden: admin only';
  end if;

  -- Verrou du tenant : sérialise les changements de rôle concurrents (règle R3).
  select t.status into v_tenant_status from public.tenants t where t.id = v_tenant for update;
  if v_tenant_status is null or v_tenant_status not in ('active', 'trial') then
    raise exception 'forbidden: tenant not active';
  end if;

  select true, p.tenant_id, lower(p.role)
    into v_target_found, v_target_tenant, v_target_role
    from public.profiles p where p.id = p_user_id;
  if v_target_tenant is not null and v_target_tenant <> v_tenant then
    raise exception 'user belongs to another tenant';
  end if;

  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then raise exception 'unknown user'; end if;

  -- Règles R2 / R3 : rétrogradation d'un admin du tenant
  if coalesce(v_target_found, false) and v_target_tenant = v_tenant
     and v_target_role = 'admin' and v_role <> 'admin' then
    if p_user_id <> v_uid then
      raise exception 'forbidden: cannot demote another admin';
    end if;
    select count(*) into v_other_admins
      from public.profiles p
     where p.tenant_id = v_tenant and lower(p.role) = 'admin' and p.is_active and p.id <> v_uid;
    if v_other_admins = 0 then
      raise exception 'forbidden: last active admin';
    end if;
  end if;

  -- Règle R4 : is_active n'est jamais modifié ici.
  insert into public.profiles (id, tenant_id, email, role, full_name, phone)
    values (p_user_id, v_tenant, v_email, v_role, p_full_name, p_phone)
  on conflict (id) do update
    set tenant_id = excluded.tenant_id,
        role = excluded.role,
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        phone = coalesce(excluded.phone, public.profiles.phone);
end $$;
revoke all on function public.attach_member(uuid, text, text, text) from public, anon;
grant execute on function public.attach_member(uuid, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- C1. provision_tenant : refus d'un compte désactivé
-- ---------------------------------------------------------------------------
create or replace function public.provision_tenant(
  p_company_name text,
  p_full_name text default null,
  p_phone text default null
) returns text
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_tenant uuid;
  v_existing text;
  v_active boolean;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select p.tenant_id::text, p.is_active into v_existing, v_active
    from public.profiles p where p.id = v_uid;
  if found and v_active is distinct from true then
    raise exception 'forbidden: account deactivated';
  end if;
  if v_existing is not null then return v_existing; end if;

  select u.email into v_email from auth.users u where u.id = v_uid;

  insert into public.tenants (name) values (coalesce(nullif(trim(p_company_name), ''), 'Mon entreprise'))
    returning id into v_tenant;

  insert into public.profiles (id, tenant_id, email, role, full_name, phone)
    values (v_uid, v_tenant, v_email, 'admin', p_full_name, p_phone)
  on conflict (id) do update
    set tenant_id = excluded.tenant_id, role = 'admin',
        full_name = coalesce(excluded.full_name, public.profiles.full_name),
        phone = coalesce(excluded.phone, public.profiles.phone);

  return v_tenant::text;
end;
$$;
revoke all on function public.provision_tenant(text, text, text) from public, anon;
grant execute on function public.provision_tenant(text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- C1. hub_record_sync_telemetry : refus d'un compte désactivé
--     (la télémétrie d'un tenant suspendu reste acceptée : supervision Hub)
-- ---------------------------------------------------------------------------
create or replace function public.hub_record_sync_telemetry(
  p_device_id text,
  p_os text default null,
  p_app_version text default null,
  p_device_name text default null,
  p_duration_ms integer default 0,
  p_pushed integer default 0,
  p_pulled integer default 0,
  p_deleted integer default 0,
  p_skipped integer default 0,
  p_error_count integer default 0,
  p_errors jsonb default '[]'::jsonb
) returns uuid
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_tenant_id uuid;
  v_active boolean;
  v_run_id uuid;
  v_status text;
begin
  if v_uid is null then
    raise exception 'Non authentifié';
  end if;

  select p.tenant_id, p.is_active into v_tenant_id, v_active
    from public.profiles p where p.id = v_uid;
  if v_active is distinct from true then
    raise exception 'Compte désactivé';
  end if;
  if v_tenant_id is null then
    raise exception 'Profil sans tenant';
  end if;

  v_status := case when p_error_count > 0 then 'error' else 'success' end;

  insert into public.sync_devices as sd (
    device_id, tenant_id, user_id, device_name, os, app_version,
    last_seen_at, last_sync_at, last_status
  ) values (
    p_device_id, v_tenant_id, v_uid, p_device_name, p_os, p_app_version,
    now(), now(), v_status
  )
  on conflict (device_id, tenant_id) do update set
    user_id = v_uid,
    device_name = coalesce(excluded.device_name, sd.device_name),
    os = coalesce(excluded.os, sd.os),
    app_version = coalesce(excluded.app_version, sd.app_version),
    last_seen_at = now(),
    last_sync_at = now(),
    last_status = excluded.last_status;

  insert into public.sync_runs (
    tenant_id, device_id, user_id, duration_ms, pushed, pulled,
    deleted, skipped, error_count, errors, app_version, os
  ) values (
    v_tenant_id, p_device_id, v_uid, p_duration_ms, p_pushed, p_pulled,
    p_deleted, p_skipped, p_error_count, coalesce(p_errors, '[]'::jsonb),
    p_app_version, p_os
  ) returning id into v_run_id;

  return v_run_id;
end;
$$;
revoke all on function public.hub_record_sync_telemetry(text, text, text, text, integer, integer, integer, integer, integer, integer, jsonb) from public, anon;
grant execute on function public.hub_record_sync_telemetry(text, text, text, text, integer, integer, integer, integer, integer, integer, jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- C3. Tables legacy : politiques restreintes à authenticated, tenant + is_active
--     (via current_tenant_id(), qui exige is_active). Tables conservées ;
--     droits SELECT du rôle PowerSync inchangés.
-- ---------------------------------------------------------------------------
drop policy if exists "Les utilisateurs voient les clients de leur tenant" on public.clients_legacy;
drop policy if exists legacy_tenant_isolation on public.clients_legacy;
create policy legacy_tenant_isolation on public.clients_legacy
  for all to authenticated
  using (tenant_id::text = (select public.current_tenant_id()))
  with check (tenant_id::text = (select public.current_tenant_id()));

drop policy if exists "Les utilisateurs voient les factures de leur tenant" on public.invoices_legacy;
drop policy if exists legacy_tenant_isolation on public.invoices_legacy;
create policy legacy_tenant_isolation on public.invoices_legacy
  for all to authenticated
  using (tenant_id::text = (select public.current_tenant_id()))
  with check (tenant_id::text = (select public.current_tenant_id()));

revoke all on table public.clients_legacy, public.invoices_legacy from anon;
-- TRUNCATE contourne la RLS : retiré aux rôles applicatifs.
revoke truncate, references, trigger on table public.clients_legacy, public.invoices_legacy from authenticated;

-- ===========================================================================
-- 2. 20261117140000_f3_attach_member_target_lock.sql (sha256 f94cf01f469c1092a502b0c04fcdf6801f132905ab7ce540d8271e6fef708499)
-- ===========================================================================
-- =============================================================================
-- F3 (suite) — Correction E1 (revue 04E) : concurrence dans attach_member
-- =============================================================================
-- À appliquer APRÈS 20261117130000_f3_member_guards_platform_active_legacy.sql,
-- qui n'est pas modifiée. Seule public.attach_member est redéfinie ; les règles
-- R1 à R5 (ADR-0087) sont inchangées.
--
-- Défaut E1 (reproduit avec deux sessions réelles) :
--   * le verrou portait sur le tenant de l'APPELANT : deux admins de tenants
--     différents ne s'excluent pas ;
--   * le profil cible était lu sans verrou : en READ COMMITTED, la seconde
--     session voyait la cible « sans tenant » tant que la première n'avait pas
--     validé ;
--   * ON CONFLICT DO UPDATE était inconditionnel : après la validation de la
--     première session, la seconde réécrivait tenant_id sur la nouvelle version
--     de la ligne ;
--   * le nombre de lignes écrites n'était pas contrôlé.
--
-- Correction :
--   1. ordre des verrous fixe : tenant de l'appelant (FOR UPDATE), puis profil
--      cible (FOR UPDATE) ; toutes les vérifications de la cible sont faites
--      APRÈS l'obtention du verrou (relecture de la dernière version validée) ;
--   2. si la cible n'a pas encore de profil (rien à verrouiller), la course se
--      résout sur la clé primaire : le DO UPDATE est conditionnel
--      (tenant_id IS NULL ou déjà égal au tenant de l'appelant) ;
--   3. GET DIAGNOSTICS ROW_COUNT : exactement une ligne doit être écrite, sinon
--      erreur explicite ; l'exception annule l'appel entier (aucune écriture
--      partielle : l'UPSERT est la seule écriture de la fonction) ;
--   4. course sur un compte sans profil où la perdante heurte l'index unique
--      non arbitre profiles_email_key (23505) — correction G1 (revue 04G) :
--      la violation n'est convertie en erreur métier QUE si, simultanément,
--        a) GET STACKED DIAGNOSTICS désigne public.profiles / profiles_email_key ;
--        b) le profil de la cible existe, porte exactement l'email inséré
--           (l'email étant unique, c'est donc lui qui a provoqué le conflit) ;
--        c) son tenant_id est NON NUL et différent du tenant de l'appelant.
--      Dans tous les autres cas (autre contrainte, cible libre, même tenant,
--      cible absente, situation non démontrée), l'erreur d'origine est relancée
--      par RAISE sans paramètre (SQLSTATE, contrainte et message conservés).
--
-- Visibilité transactionnelle (démontrée par les tests) :
--   * le contrôle d'unicité B-tree attend la fin d'une transaction concurrente
--     en cours et ne lève 23505 que si elle a VALIDÉ ;
--   * attach_member est VOLATILE : en READ COMMITTED, l'instruction exécutée dans
--     le gestionnaire prend un nouvel instantané et voit la ligne validée ;
--   * en REPEATABLE READ / SERIALIZABLE, l'instantané est figé : la ligne peut
--     être invisible, la condition b) échoue et l'erreur d'origine est relancée
--     (comportement sûr : jamais de conversion ni de succès).
--
-- Idempotente. Ne supprime aucune donnée.
-- =============================================================================

-- Décision du gestionnaire unique_violation, isolée pour être testée de façon
-- déterministe (la branche de conversion n'est atteignable qu'en concurrence).
-- SECURITY INVOKER : exécutée avec les droits de l'appelant ; seul attach_member
-- (propriétaire postgres) l'appelle. Aucun droit pour anon / authenticated.
create or replace function private.attach_member_email_conflict_is_concurrent(
  p_schema text,
  p_table text,
  p_constraint text,
  p_user_id uuid,
  p_email text,
  p_caller_tenant uuid
) returns boolean
language sql stable security invoker
set search_path = ''
as $$
  select coalesce(
           p_schema = 'public'
       and p_table = 'profiles'
       and p_constraint = 'profiles_email_key'
       and p_caller_tenant is not null
       and exists (
             select 1
               from public.profiles p
              where p.id = p_user_id
                and p.email = p_email
                and p.tenant_id is not null
                and p.tenant_id <> p_caller_tenant
           ),
         false);
$$;
revoke all on function private.attach_member_email_conflict_is_concurrent(text, text, text, uuid, text, uuid)
  from public, anon, authenticated;

create or replace function public.attach_member(
  p_user_id uuid,
  p_role text default 'user',
  p_full_name text default null,
  p_phone text default null
) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_caller_role text;
  v_caller_active boolean;
  v_tenant uuid;
  v_tenant_status text;
  v_target_found boolean;
  v_target_tenant uuid;
  v_target_role text;
  v_email text;
  v_role text := case when lower(coalesce(p_role, '')) = 'admin' then 'admin' else 'user' end;
  v_other_admins integer;
  v_rows integer;
  v_err_schema text;
  v_err_table text;
  v_err_constraint text;
begin
  if v_uid is null then raise exception 'not authenticated'; end if;

  select lower(p.role), p.is_active, p.tenant_id
    into v_caller_role, v_caller_active, v_tenant
    from public.profiles p where p.id = v_uid;
  if not found then raise exception 'forbidden: no profile'; end if;
  if v_caller_active is distinct from true then raise exception 'forbidden: account deactivated'; end if;
  if v_caller_role is distinct from 'admin' or v_tenant is null then
    raise exception 'forbidden: admin only';
  end if;

  -- Verrou 1 : tenant de l'appelant. Sérialise les changements de rôle du même
  -- tenant (règle R3).
  select t.status into v_tenant_status from public.tenants t where t.id = v_tenant for update;
  if v_tenant_status is null or v_tenant_status not in ('active', 'trial') then
    raise exception 'forbidden: tenant not active';
  end if;

  -- Verrou 2 : profil cible (E1). Une session concurrente qui détient la ligne
  -- est attendue ; la lecture porte ensuite sur la dernière version validée.
  select p.tenant_id, lower(p.role)
    into v_target_tenant, v_target_role
    from public.profiles p where p.id = p_user_id
    for update;
  v_target_found := found;

  if v_target_tenant is not null and v_target_tenant <> v_tenant then
    raise exception 'user belongs to another tenant';
  end if;

  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then raise exception 'unknown user'; end if;

  -- Règles R2 / R3 : rétrogradation d'un admin du tenant (données lues sous verrou)
  if v_target_found and v_target_tenant = v_tenant
     and v_target_role = 'admin' and v_role <> 'admin' then
    if p_user_id <> v_uid then
      raise exception 'forbidden: cannot demote another admin';
    end if;
    select count(*) into v_other_admins
      from public.profiles p
     where p.tenant_id = v_tenant and lower(p.role) = 'admin' and p.is_active and p.id <> v_uid;
    if v_other_admins = 0 then
      raise exception 'forbidden: last active admin';
    end if;
  end if;

  -- Règle R4 : is_active n'est jamais modifié ici.
  -- DO UPDATE conditionnel : couvre la course sur un compte SANS profil (aucune
  -- ligne à verrouiller ci-dessus) ; un profil rattaché entre-temps à un autre
  -- tenant n'est jamais réécrit.
  begin
    insert into public.profiles as pr (id, tenant_id, email, role, full_name, phone)
      values (p_user_id, v_tenant, v_email, v_role, p_full_name, p_phone)
    on conflict (id) do update
      set tenant_id = excluded.tenant_id,
          role = excluded.role,
          full_name = coalesce(excluded.full_name, pr.full_name),
          phone = coalesce(excluded.phone, pr.phone)
      where pr.tenant_id is null or pr.tenant_id = excluded.tenant_id;
    get diagnostics v_rows = row_count;
  exception when unique_violation then
    -- Course sur un compte sans profil : si les deux insertions franchissent
    -- simultanément le pré-contrôle de la clé primaire, la perdante peut
    -- heurter l'index unique non arbitre profiles_email_key, après validation
    -- de la gagnante. Conversion en erreur métier UNIQUEMENT si la décision
    -- ci-dessous l'établit (voir l'en-tête) ; sinon l'erreur d'origine est
    -- relancée telle quelle.
    get stacked diagnostics
      v_err_schema     = schema_name,
      v_err_table      = table_name,
      v_err_constraint = constraint_name;
    if private.attach_member_email_conflict_is_concurrent(
         v_err_schema, v_err_table, v_err_constraint, p_user_id, v_email, v_tenant) then
      raise exception 'user belongs to another tenant (concurrent insert)';
    end if;
    raise;
  end;

  if v_rows is distinct from 1 then
    raise exception 'user belongs to another tenant (concurrent attach)';
  end if;
end $$;
revoke all on function public.attach_member(uuid, text, text, text) from public, anon;
grant execute on function public.attach_member(uuid, text, text, text) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Contrôles après application : toute garantie manquante annule la transaction
-- ---------------------------------------------------------------------------
do $post$
declare
  ecarts text[] := '{}';
begin
  if to_regclass('private.platform_admins') is null then ecarts := ecarts || 'private.platform_admins absente'::text; end if;
  if to_regprocedure('private.platform_admin_eligible()') is null then ecarts := ecarts || 'private.platform_admin_eligible() absente'::text; end if;
  if to_regprocedure('private.attach_member_email_conflict_is_concurrent(text,text,text,uuid,text,uuid)') is null then
    ecarts := ecarts || 'private.attach_member_email_conflict_is_concurrent absente'::text;
  end if;
  if not exists (select 1 from pg_trigger where tgname = 'trg_00_guard_profile_authority'
                 and tgrelid = 'public.profiles'::regclass and not tgisinternal) then
    ecarts := ecarts || 'trigger trg_00_guard_profile_authority absent'::text;
  end if;

  -- profiles : seules full_name et phone modifiables par authenticated, rien pour anon
  if has_column_privilege('authenticated', 'public.profiles', 'role', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'tenant_id', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'is_active', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'email', 'UPDATE') then
    ecarts := ecarts || 'authenticated peut encore modifier une colonne d''autorité de profiles'::text;
  end if;
  if not has_column_privilege('authenticated', 'public.profiles', 'full_name', 'UPDATE') then
    ecarts := ecarts || 'authenticated ne peut plus modifier profiles.full_name'::text;
  end if;
  if has_table_privilege('anon', 'public.profiles', 'SELECT') or has_table_privilege('anon', 'public.profiles', 'UPDATE') then
    ecarts := ecarts || 'anon garde un droit sur profiles'::text;
  end if;
  if coalesce((select column_default from information_schema.columns
               where table_schema = 'public' and table_name = 'profiles' and column_name = 'role'), '') not like '''user''%' then
    ecarts := ecarts || 'rôle par défaut de profiles différent de ''user'''::text;
  end if;

  -- Fonctions SECURITY DEFINER : rien pour anon ; purge et KPI réservés à service_role
  if has_function_privilege('anon', 'public.provision_tenant(text,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.attach_member(uuid,text,text,text)', 'EXECUTE')
     or has_function_privilege('anon', 'public.hub_purge_old_sync_runs(integer)', 'EXECUTE')
     or has_function_privilege('anon', 'public.hub_record_sync_telemetry(text,text,text,text,integer,integer,integer,integer,integer,integer,jsonb)', 'EXECUTE')
     or has_function_privilege('anon', 'public.is_superadmin()', 'EXECUTE') then
    ecarts := ecarts || 'anon peut encore exécuter une fonction SECURITY DEFINER'::text;
  end if;
  if has_function_privilege('authenticated', 'public.hub_purge_old_sync_runs(integer)', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.hub_collect_daily_kpis(date)', 'EXECUTE') then
    ecarts := ecarts || 'authenticated peut encore lancer la purge ou le calcul des KPI'::text;
  end if;
  if not has_function_privilege('authenticated', 'public.attach_member(uuid,text,text,text)', 'EXECUTE')
     or not has_function_privilege('authenticated', 'public.provision_tenant(text,text,text)', 'EXECUTE') then
    ecarts := ecarts || 'authenticated ne peut plus appeler attach_member ou provision_tenant (desktop bloqué)'::text;
  end if;
  if has_schema_privilege('authenticated', 'private', 'USAGE') or has_schema_privilege('anon', 'private', 'USAGE') then
    ecarts := ecarts || 'le schéma private reste utilisable par anon ou authenticated'::text;
  end if;

  -- Superadmin : plus aucune lecture de profiles.role ; contexte tenant exige is_active
  if pg_get_functiondef('public.is_superadmin()'::regprocedure) ilike '%profiles%' then
    ecarts := ecarts || 'is_superadmin() lit encore profiles'::text;
  end if;
  if pg_get_functiondef('public.current_tenant_id()'::regprocedure) not ilike '%is_active%' then
    ecarts := ecarts || 'current_tenant_id() n''exige pas is_active'::text;
  end if;

  -- Tables legacy : politique limitée à authenticated
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('clients_legacy', 'invoices_legacy')
             and policyname <> 'legacy_tenant_isolation') then
    ecarts := ecarts || 'ancienne politique encore présente sur une table legacy'::text;
  end if;
  if (select count(*) from pg_policies where schemaname = 'public' and tablename in ('clients_legacy', 'invoices_legacy')
        and policyname = 'legacy_tenant_isolation' and roles = '{authenticated}') <> 2 then
    ecarts := ecarts || 'politique legacy_tenant_isolation absente ou non limitée à authenticated'::text;
  end if;

  if cardinality(ecarts) > 0 then
    raise exception 'F3 : contrôles après application en échec, transaction annulée : %', array_to_string(ecarts, ' ; ');
  end if;
  raise notice 'F3 : contrôles après application conformes. Relire la section 4, puis COMMIT ou ROLLBACK.';
end
$post$;

-- ---------------------------------------------------------------------------
-- 4. Relecture nominative AVANT décision (ADR-0087, risque « amorçage »)
-- ---------------------------------------------------------------------------
-- 4.1 Administrateurs plateforme amorcés depuis profiles.role : chaque ligne doit
--     être une personne légitime. Sinon : ROLLBACK, corriger, recommencer.
select pa.user_id, p.email, pa.reason, pa.granted_at, pa.revoked_at, p.is_active
from private.platform_admins pa
left join public.profiles p on p.id = pa.user_id
order by p.email;

-- 4.2 Profils par rôle (le desktop refuse désormais tout rôle autre que admin / user,
--     y compris les anciennes orthographes operator / operateur, lues comme user).
select coalesce(role, '(NULL)') as role, count(*) as profils,
       count(*) filter (where is_active) as actifs
from public.profiles group by 1 order by 1;

-- 4.3 Organisations sans administrateur actif (attach_member ne pourra rien y faire :
--     correction par service_role / Hub).
select t.id, t.name, t.status
from public.tenants t
where not exists (select 1 from public.profiles p
                  where p.tenant_id = t.id and p.is_active and lower(p.role) = 'admin')
order by t.name;

-- Transaction OUVERTE. Décider maintenant :   COMMIT;   ou   ROLLBACK;
