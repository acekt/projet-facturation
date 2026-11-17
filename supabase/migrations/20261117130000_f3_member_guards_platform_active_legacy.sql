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
