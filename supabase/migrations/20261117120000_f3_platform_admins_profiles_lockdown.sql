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
